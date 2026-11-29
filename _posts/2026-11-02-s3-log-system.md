---
title: S3 로그 시스템
description: 로그를 몇 달씩 S3에 두고 SQL로 꺼내 볼 때 저장, 변환, 조회 중 어디서 돈이 나가고 어떻게 줄이는지 로그가 지나가는 순서로 따라간다.
date: 2026-11-02 12:00:00 +0900
series: 인프라 운영
tags: [s3, athena, glue, iceberg, elasticsearch, logging]
scripts: [figures/s3-log-system.js]
---

## 요약

- 검색 엔진(Elasticsearch)은 로그 한 줄을 여러 벌로 불려서 늘 켜 둔 서버 디스크에 둔다. 그래서 며칠치만 두고, 오래 둘 로그는 디스크값이 약 7분의 1인 파일 저장소로 옮긴다.
- 파일 저장소(S3)에 쌓인 원본은 출처마다 형식이 달라 바로 조회하기 어렵다. 그래서 SQL로 읽기 좋은 표 형식으로 바꾸는 변환 작업을 계속 돌린다.
- 클라우드의 변환 서비스(Glue)는 실행할 때마다 최소 요금이 붙는다. 같은 변환 프로그램을 값싼 컨테이너에서 쉬지 않고 돌려 이 고정 요금을 없앴다.
- 직접 돌리면 어디까지 읽었는지도 직접 적어 둬야 한다. 그런데 큰 파일에는 다 올라온 시각이 아니라 올리기 시작한 시각이 찍힌다. 그래서 "마지막으로 읽은 시각 이후 파일만" 읽으면 늦게 다 올라온 큰 파일을 영영 건너뛴다. 이를 막으려고 최근 구간을 한 번 더 훑고, 이미 처리한 파일에는 표시를 붙여 두 번 읽지 않게 한다.
- 조회 요금은 읽은 양만큼 낸다. 시간 조건 하나를 붙이면 같은 결과를 내면서 읽는 양이 24GB에서 1GB로 준다. 파일을 나눠 담는 폴더 단위(파티션)를 너무 잘게 잡으면 작은 파일이 쌓이므로, 읽기와 쓰기를 함께 보고 처음에 정한다.

## 전체 구조

이 시스템은 서비스 로그를 S3에 몇 달씩 쌓아 두고, 필요할 때 SQL로 꺼내 보게 한다. S3는 AWS의 파일 저장소이고, 파일을 폴더 경로 같은 이름으로 넣고 꺼낸다.

- **Elasticsearch**: 아래 흐름 밖에 따로 있는 검색 엔진이다. 바로 검색해야 하는 며칠치 로그만 두고, 그보다 오래 둘 로그는 아래 흐름을 탄다.
- **수집기**: 서비스 로그를 모아 압축한 JSON 파일로 S3에 시간 폴더별로 떨어뜨린다.
- **S3 원본**: 수집기가 떨어뜨린 원본 파일이 쌓이는 곳이다.
- **변환 컨테이너**: 원본을 읽어 열 단위로 압축하는 Parquet 파일로 바꾼다.
- **Iceberg 테이블**: S3에 흩어진 Parquet 파일 묶음을 DB 테이블 하나처럼 다루게 하는 형식이다. 변환 컨테이너가 새 파일을 여기에 덧붙인다.
- **Athena**: S3의 파일에 바로 SQL을 실행하는 조회 서비스다.
- **Glue Data Catalog**: 어떤 S3 경로가 어떤 테이블인지 적어 둔 목록이다. 로그가 지나가는 길 밖에 있고, Athena가 테이블 위치를 찾을 때 본다.

```flow
수집기 → S3 원본 → 변환 컨테이너 → Iceberg 테이블 → Athena
```

화살표는 로그가 넘어가는 길이다.

1. S3 원본 로그: 원본 그대로는 조회가 어려운 이유
2. Glue 변환 비용: 실행마다 붙는 고정 과금 없애기
3. 직접 만든 북마크: 읽은 파일은 건너뛰고 경계의 파일은 흘리지 않기
4. Athena 스캔 비용: 파티션 조건으로 읽는 양 줄이기
5. 작은 파일과 파티션 스펙: 잦은 커밋이 남긴 파일과 그 하한

## S3 원본 로그

Elasticsearch는 로그 한 줄을 받으면 세 가지를 디스크에 쓴다. 원문(`_source`), 단어마다 그 단어가 든 문서 번호를 적은 역색인, 집계용으로 필드 값을 열로 모은 doc values다. 복제본 수는 기본 1이라 이 묶음이 다른 서버에 한 벌 더 생긴다. 아래 그림처럼 같은 로그가 S3에는 압축 파일 한 벌로 놓인다.

<figure class="fig" data-figure="s3-log-system-es-store">
  <figcaption>로그 한 줄이 Elasticsearch와 S3에 놓이는 모양 (블록 크기는 대략값)</figcaption>
</figure>

디스크값만 견줘도 차이가 크다. 여기에 Elasticsearch는 색인 크기와 늘 켜 둔 서버 시간이 따로 붙는다.

- gp3 EBS(AWS 서버 디스크): GB당 월 0.08달러, 복제본 1이면 0.16달러
- S3 Standard: GB당 월 0.023달러, 약 7배 싸다

가격은 us-east-1 공개 가격표(2026년 11월 기준)다. 그래서 검색 엔진에는 며칠치만 두고, ILM(인덱스 나이에 따라 단계를 옮기고 지우는 정책)으로 `min_age: 5d`가 지난 인덱스를 지운다. 오래 둘 로그는 S3로 가고, 그 뒤로 변환과 조회에 새 비용이 생긴다.

S3로 온 로그는 소스마다 경로가 다르다. Fluentd는 `dt=20261102/hour=14/`처럼 `key=value` 꼴 폴더(Hive 스타일)로 떨어뜨린다. WAF는 AWS가 정한 `YYYY/MM/dd/HH/mm/` 폴더로, CloudFront는 기본으로 날짜와 시간을 파일 이름에 넣어 한 폴더로 떨어뜨린다. 버킷은 하나만 두고 입력, 상태(`bookmarks/`), 출력(`iceberg/`)을 프리픽스로 나눈다. 권한과 수명 주기 규칙이 프리픽스 단위로 걸리기 때문이다.

수명 주기 규칙은 객체 나이에 따라 저장 등급을 바꾼다. 입력에만 걸어, 30일 뒤 꺼낼 때 시간이 걸리는 대신 싼 Glacier로 내린다.

원본 그대로는 조회에 불리하다. 로그에서 `level` 열 하나만 보려 할 때 포맷에 따라 읽는 양이 다르다.

- JSON: 한 줄에 모든 필드가 붙은 행 단위 포맷이라 파일 전체를 풀어 읽는다.
- Parquet: 같은 열끼리 모아 저장해 필요한 열만 읽고, 열마다 최솟값과 최댓값을 적어 둔다.

그래서 원본을 Parquet으로 바꿔 Iceberg 테이블에 쌓는다. **Iceberg**: 데이터 파일 목록, 스키마, 파티션을 메타데이터 파일로 관리해 S3의 파일 묶음을 테이블처럼 쓰게 하는 테이블 형식이다.

## Glue 변환 비용

변환은 처음에 Glue로 돌렸다. Glue는 여러 머신에 나눠 데이터를 처리하는 엔진인 Spark를 AWS가 대신 띄워 주는 서비스이고, DPU 시간으로 과금한다. DPU 하나는 vCPU 4개와 메모리 16GB이고, 시간당 0.44달러다.

- Spark 잡: 지정하지 않으면 10 DPU를 잡고, 실행마다 최소 1분을 낸다.
- 크롤러: S3 파일을 훑어 스키마를 추론해 카탈로그에 등록한다. 실행마다 최소 10분을 낸다.

과금은 일한 DPU가 아니라 잡은 DPU 전체에 붙는다. 아래 그림처럼 파일 몇 개를 옮기는 잡도 10 DPU를 모두 내고, 1분 만에 끝난 크롤러도 10분어치를 낸다.

<figure class="fig" data-figure="s3-log-system-glue-bill">
  <figcaption>Spark 잡 한 번과 크롤러 한 번의 과금 구간 (시간은 예시값)</figcaption>
</figure>

30분 스케줄로 하루 48번, 한 번에 5분 도는 10 DPU 잡이면 이렇다(예시 계산).

```text
10 DPU × 5/60 시간 × 0.44달러 × 48회 = 약 17.6달러/일, 한 달 약 530달러
```

스케줄을 1시간으로 늦추면 한 번에 처리할 파일이 두 배라 실행 시간이 늘어난다. 줄어드는 것은 실행마다 붙는 최소 과금과 크롤러 10분뿐이라 총액은 절반까지 줄지 않았다.

그래서 잡을 계속 떠 있게 했다. Glue는 Spark 런타임을 담은 Docker 이미지를 내놓는다. 이 이미지를 ECS Fargate Spot(언제든 회수될 수 있는 대신 싼 컨테이너 실행 환경)에 올려 상시 루프로 돌리면, 과금이 태스크가 떠 있는 시간으로 바뀌고 vCPU와 메모리를 일의 양에 맞춰 고를 수 있다.

Fargate Spot은 자원을 회수하기 2분 전에 종료 신호를 보내고, `stopTimeout`(최대 120초)이 지나면 강제로 끝낸다. 그래서 루프는 짧은 단위로 커밋하고, 다시 떠도 이어서 돌게 만든다. 이어서 돌려면 어디까지 처리했는지를 알아야 한다.

## 직접 만든 북마크

관리형 Glue에는 어디까지 처리했는지 남겨 두는 작업 북마크(job bookmark)가 있지만, 컨테이너 이미지에서는 빠진다. 없으면 돌 때마다 같은 파일을 다시 읽는다.

관리형 북마크는 S3 객체의 마지막 수정 시각(`LastModified`)으로 새 파일을 가린다. 같은 방식으로 서비스마다 상태 파일을 `bookmarks/` 아래에 두고 "여기까지 봤다"는 시각(기준선)을 `max_last_modified`로 적는다. 한 번 돌 때는 `hour` 하나만 처리하고 커밋해서, 실패해도 그 시간대만 다시 하면 된다.

기준선보다 늦은 파일만 읽는 규칙은 경계에서 파일을 흘린다. 큰 파일을 조각으로 나눠 올리는 멀티파트 업로드에서 `LastModified`는 업로드를 **시작한 시각**이다.

```text
11:50  큰 파일 업로드 시작 (LastModified = 11:50)
11:55  다른 파일 처리, 기준선 → 11:55
11:58  큰 파일 업로드 끝, 목록에 나타남 → 기준선보다 이르므로 영영 안 읽힘
```

관리형 북마크는 마지막 15분 안에 수정된 파일을 따로 추적하는 옵션(`maxBand`)으로 이 문제를 막는다. 직접 만든 북마크에도 기준선 이전 구간을 다시 보는 창을 두었다. 아래 그림은 기준선만 쓸 때와 되돌아보는 창을 둘 때를 차례로 보여 준다. 첫 목록 뒤에 늦게 나타난 파일이 두 번째 실행에서 읽히는지 비교한다.

<figure class="fig" data-figure="s3-log-system-edge">
  <figcaption>늦게 보인 파일과 되돌아보는 창</figcaption>
</figure>

기준선만 쓰면 늦게 보인 파일은 영영 읽히지 않는다. 창을 두면 기준선 이전 구간을 한 번 더 보고, 처리한 파일에 붙여 둔 객체 태그(`etl_processed=true`)가 없는 파일만 골라 처리한다. 태그 조회는 파일마다 요청 하나라 창 안의 파일만 본다.

기준선은 되돌리지 않고, 성공한 배치까지만 커밋한다. 되돌리면 같은 구간이 중복으로 쌓이고, 실패했는데 앞서 가면 그 사이가 통째로 빈다. 이렇게 쌓인 테이블을 Athena가 읽는다.

## Athena 스캔 비용

Athena는 자기 저장소 없이 S3의 파일에 SQL을 실행한다. 실행 시간이 아니라 읽은 바이트로 과금하고, 1TB당 5달러에 쿼리마다 최소 10MB다. 그래서 읽을 파일을 얼마나 거르느냐가 요금을 정한다.

쿼리 하나는 메타데이터를 차례로 거쳐 읽을 파일을 고른다.

- 카탈로그: 테이블의 현재 `metadata.json` 경로를 준다.
- 매니페스트 목록(manifest list): 가장 최근 커밋 시점(스냅샷)의 매니페스트들과 각각의 파티션 값 범위.
- 매니페스트(manifest): 데이터 파일 목록과 파일마다의 파티션 값, 열별 최솟값과 최댓값.

아래 그림처럼 파티션 범위로 매니페스트를 거르고, 남은 매니페스트에서 데이터 파일을 거른 뒤 필요한 파일만 읽는다.

<figure class="fig" data-figure="s3-log-system-catalog">
  <figcaption>쿼리 하나가 카탈로그와 Iceberg 메타데이터를 거쳐 파일에 닿는 순서</figcaption>
</figure>

Iceberg가 스키마와 파일 목록을 자기 메타데이터로 들고 있어서 크롤러가 필요 없다. 테이블은 `PARTITIONED BY (environment, service, dt, hour)`로 Athena에서 한 번 만든다.

파일을 거르는 근거는 `WHERE`의 파티션 조건이다. 아래 그림은 14시 로그를 조회하며 `dt`만 걸 때와 `hour`까지 걸 때를 차례로 보여 준다. 칠해지는 폴더 수를 비교한다.

<figure class="fig" data-figure="s3-log-system-scan">
  <figcaption>1시간을 조회할 때 읽는 시간 폴더 (폴더 하나 1GB로 가정)</figcaption>
</figure>

결과 행은 같은데 `dt`만 걸면 그날 24개 폴더를 다 읽어 24GB, `hour`까지 걸면 1GB다. 테이블에 `hour` 파티션이 있어도 쿼리가 그 조건을 걸지 않으면 거를 근거가 없다.

워크그룹(쿼리 설정과 한도를 묶는 단위)에 쿼리당 스캔 한도를 걸면 되지 않나 싶지만, 취소된 쿼리도 취소될 때까지 읽은 만큼 과금된다. 한도에 걸리면 결과는 없고 요금은 한도까지 나간다.

## 작은 파일과 파티션 스펙

상시 루프는 몇 초에 한 번꼴로 테이블에 덧붙이고, 커밋마다 새 데이터 파일이 생긴다. Iceberg의 목표 파일 크기는 기본 512MB지만, 10초마다 커밋하면 10초 동안 들어온 로그만큼의 파일이 생긴다. 스캔 바이트가 같아도 파일이 많으면 매니페스트 항목과 S3 요청이 늘어 쿼리가 느려진다.

아래 그림처럼 10초 커밋이면 하루 파티션에 8,640개가 쌓이고, `OPTIMIZE`를 여러 번 돌려야 시간 파티션마다 하나 남짓으로 준다.

<figure class="fig" data-figure="s3-log-system-small-files">
  <figcaption>하루 파티션의 파일 수와 OPTIMIZE 실행 (10초마다 커밋 가정)</figcaption>
</figure>

```sql
OPTIMIZE logs.app_logs REWRITE DATA USING BIN_PACK
WHERE dt = '20261102';
```

`ICEBERG_OPTIMIZE_MORE_RUNS_NEEDED`로 끝나면 실패가 아니라 남은 일이 있다는 뜻이라, 성공할 때까지 같은 문을 반복한다. 합치면서 읽은 바이트도 과금되고, 옛 파일은 `VACUUM`이 기본 5일보다 오래된 스냅샷을 만료시킬 때 지워진다.

압축을 잘 돌려도 파일 수는 파티션 수 아래로 내려가지 않는다. 파티션마다 파일이 최소 하나는 있어야 해서, `hour`를 넣으면 서비스 3개에 하루 72칸이 생긴다. 아래 그림처럼 `hour`를 빼면 파일 수는 줄지만 1시간 조회가 하루치를 읽는다.

<figure class="fig" data-figure="s3-log-system-partition">
  <figcaption>hour가 있는 스펙과 없는 스펙의 하루 (서비스 3개)</figcaption>
</figure>

`hour`를 빼고 `ts` 최솟값과 최댓값으로 건너뛰길 기대해도, 하루치를 한 파일로 합치면 그 파일의 `ts` 범위가 하루 전체라 걸러지지 않는다. 읽는 쪽은 잘게 자르길, 쓰는 쪽은 덜 자르길 원해서 같은 키를 반대로 당긴다.

스펙은 나중에 바꾸기도 어렵다. Iceberg는 스펙을 바꿔도 이미 쓴 파일을 옛 스펙으로 두고, Athena에는 파티션 스펙을 바꾸는 문이 없다. 새로 만든다면 `PARTITIONED BY (day(ts))`처럼 `ts`에서 파티션을 끌어내는 숨은 파티셔닝(hidden partitioning)으로, 쿼리가 `ts` 조건만 걸어도 파티션을 거르게 한다.

## 참고

- [Elastic: Index settings (number_of_replicas)](https://www.elastic.co/docs/reference/elasticsearch/index-settings/index-modules)
- [Elastic: Index lifecycle](https://www.elastic.co/docs/manage-data/lifecycle/index-lifecycle-management/index-lifecycle)
- [Amazon S3: Lifecycle transition considerations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html)
- [Amazon S3: Object metadata (Last-Modified)](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingMetadata.html)
- [Amazon CloudFront: Standard logging (access logs)](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/standard-logging.html)
- [AWS WAF: Sending web ACL traffic logs to an Amazon S3 bucket](https://docs.aws.amazon.com/waf/latest/developerguide/logging-s3.html)
- [Amazon S3 Pricing](https://aws.amazon.com/s3/pricing/)
- [Amazon EBS Pricing](https://aws.amazon.com/ebs/pricing/)
- [AWS Glue Pricing](https://aws.amazon.com/glue/pricing/)
- [AWS Glue: Develop and test jobs locally using a Docker image](https://docs.aws.amazon.com/glue/latest/dg/develop-local-docker-image.html)
- [AWS Glue: Tracking processed data using job bookmarks](https://docs.aws.amazon.com/glue/latest/dg/monitor-continuations.html)
- [AWS Glue: Amazon S3 connection options (maxBand)](https://docs.aws.amazon.com/glue/latest/dg/aws-glue-programming-etl-connect-s3-home.html)
- [Amazon ECS: Fargate Spot termination notices](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-capacity-providers.html)
- [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/)
- [Amazon Athena: Query Apache Iceberg tables](https://docs.aws.amazon.com/athena/latest/ug/querying-iceberg.html)
- [Amazon Athena: Create Iceberg tables (table properties, partition transforms)](https://docs.aws.amazon.com/athena/latest/ug/querying-iceberg-creating-tables.html)
- [Amazon Athena: Optimize Iceberg tables (OPTIMIZE, VACUUM)](https://docs.aws.amazon.com/athena/latest/ug/querying-iceberg-data-optimization.html)
- [Amazon Athena: Workgroup data usage controls](https://docs.aws.amazon.com/athena/latest/ug/workgroups-setting-control-limits-cloudwatch.html)
- [Apache Iceberg: Performance (scan planning)](https://iceberg.apache.org/docs/latest/performance/)
- [Apache Iceberg: Partition evolution](https://iceberg.apache.org/docs/latest/evolution/)
- [Apache Iceberg: Configuration (write.target-file-size-bytes)](https://iceberg.apache.org/docs/latest/configuration/)
- 원글: [Elastic Search 데이터 삭제 정책 등록(ILM)](https://kimjanghyun1010.tistory.com/21)
