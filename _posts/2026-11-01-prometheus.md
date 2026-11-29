---
title: Prometheus 모니터링
description: 주기마다 숫자를 가져가는 Prometheus가 점 사이의 몰림, 느린 꼬리 요청, 밖에서만 보이는 장애를 어떻게 잡고 알리고 오래 남기는지 수집부터 Thanos까지 흐름 순서로 따라간다.
date: 2026-11-01 12:00:00 +0900
series: 인프라 운영
tags: [prometheus, monitoring, promql, alertmanager, thanos]
scripts: [figures/prometheus.js]
---

## 요약

- Prometheus는 서버와 앱이 숫자를 내놓는 주소를 주기마다 찾아가 읽어 온다. 수집 성공 지표 `up`이 1이면 그 주소가 응답했다는 뜻일 뿐, 숫자가 맞다는 뜻은 아니다. 그래서 숫자를 다른 시스템에서 받아 와 내놓는 프로그램은 마지막으로 받아 오기에 성공한 시각도 함께 내놓게 한다. 사용자가 겪는 장애는 밖에서 사용자처럼 요청을 보내 확인한다.
- 수집과 수집 사이의 사건은 늘기만 하는 누적 숫자(Counter)로 쌓아 초당 증가율로 읽는다. 증가율은 구간 전체의 평균이라 짧은 몰림이 묽어진다.
- 드문 느린 요청은 응답 시간 구간마다 요청 수를 세는 Histogram으로 잡고, 느린 쪽 1%가 시작되는 값으로 읽는다. 구간과 분류 값이 늘수록 저장할 숫자 줄도 곱으로 는다.
- 알림 조건이 일정 시간 이어져야 알리게 하면 순간 튐은 걸러지지만 진짜 장애도 그만큼 늦게 알린다. 알림을 보내는 Alertmanager는 비슷한 알림을 묶고, 원인 알림이 뜨면 그 결과로 생긴 알림을 막는다.
- Prometheus는 데이터를 서버 한 대의 디스크에 15일만 남긴다. 오래 볼 데이터는 Thanos로 S3 같은 파일 저장소에 올리고, 해상도를 낮춰 읽는다.

## 전체 구조

Prometheus는 서버와 앱이 내놓는 숫자를 주기마다 가져와 시간순으로 쌓고, 조건에 걸리면 사람을 부른다.

- **exporter**: OS나 앱이 세는 숫자를 `/metrics` 주소에 텍스트로 내주는 프로그램.
- **Prometheus**: 주기마다 `/metrics`를 가져가 시계열 DB(TSDB)에 적고, 알림 규칙을 평가한다.
- **Alertmanager**: Prometheus가 만든 알림을 묶어 Slack 같은 곳으로 보낸다.
- **Thanos**: 알림 흐름 밖에서 Prometheus 옆에 붙는다. TSDB에 쌓인 데이터를 S3 같은 파일 저장소에 올려, 여러 Prometheus의 데이터를 오래 조회하게 한다.

```flow
exporter → Prometheus(TSDB) → Alertmanager → Slack
```

Prometheus는 값을 받아 두지 않고 가지러 간다(pull). `scrape_interval`(기본 1분, 흔히 15초로 줄인다)마다 대상의 `/metrics`에 HTTP GET을 보내고, 돌아온 텍스트를 시각과 함께 적는다. 이 한 번의 수집을 스크레이프(scrape)라고 한다.

```text
node_cpu_seconds_total{cpu="0",mode="idle"} 8231.52
node_cpu_seconds_total{cpu="0",mode="user"} 912.07
```

중괄호 안의 `cpu="0"` 같은 이름과 값 쌍을 라벨(label)이라고 한다. 지표 이름과 라벨 값이 모두 같은 줄이 시간에 따라 쌓인 것을 시계열(time series) 하나라고 한다. 위 두 줄은 시계열 두 개다. 아래 그림처럼 대상마다 15초에 한 칸씩 쌓인다.

<figure class="fig" data-figure="prometheus-scrape">
  <figcaption>15초마다 세 대상에서 값을 가져오는 스크레이프</figcaption>
</figure>

Prometheus가 아는 것은 이 점들뿐이다.

1. 수집 실패와 외부 프로브: 스크레이프가 성공해도 놓치는 장애를 잡는다.
2. Counter와 rate: 점 사이에서 일어난 몰림을 남긴다.
3. Histogram: 평균에 묻히는 느린 요청을 센다.
4. 알림 규칙과 Alertmanager: 조건을 평가해 사람을 부른다.
5. TSDB와 장기 보관: 15일 넘는 데이터를 Thanos로 옮긴다.

## 수집 실패와 외부 프로브

Prometheus는 스크레이프마다 `up`을 스스로 적는다. 성공하면 1, 실패하면 0이다. 가져가는 쪽이 Prometheus라서 대상이 죽은 것도 Prometheus가 먼저 안다.

다만 `up` 1은 `/metrics`가 응답했다는 뜻까지다. exporter가 값을 다른 곳에서 읽어 오는 구조라면 그 읽기가 실패해도 `/metrics`는 멀쩡히 응답한다. 큐의 컨슈머 수를 RabbitMQ API로 읽어 내주는 exporter를 파이썬 `prometheus_client`로 만들면 이렇다.

```python
consumers = Gauge('rabbitmq_queue_consumers', 'Consumers on the queue', ['queue'])
last_ok = Gauge('rabbitmq_poll_last_success_timestamp_seconds', 'Last successful poll')

def poll(queue):
    r = requests.get(f'{API}/queues/%2F/{queue}', auth=AUTH, timeout=5)
    r.raise_for_status()
    consumers.labels(queue).set(r.json()['consumers'])
    last_ok.set_to_current_time()
```

조회가 실패하면 Gauge는 직전 값을 그대로 내준다. 실제 컨슈머는 0인데 그래프는 5에서 평평하고 `up`도 1이다. 그래서 마지막 성공 시각을 같이 내보내고, 그 시각이 60초 넘게 묵으면 PromQL(Prometheus의 조회 언어)로 알린다.

```promql
time() - rabbitmq_poll_last_success_timestamp_seconds > 60
```

안쪽 숫자가 전부 정상이어도 사용자는 못 들어올 수 있다. 인증서가 만료됐거나 DNS가 잘못되면 앱의 `/metrics`는 그대로 응답한다. blackbox exporter는 Prometheus의 부름을 받아 그 주소에 사용자처럼 HTTP, TCP, DNS 요청을 보내고 결과를 `probe_success`(성공 1, 실패 0)와 `probe_ssl_earliest_cert_expiry`(인증서 만료 시각) 같은 지표로 돌려준다.

아래 그림처럼 인증서가 만료되면 안쪽의 `up`과 바깥의 `probe_success`가 갈린다.

<figure class="fig" data-figure="prometheus-blackbox">
  <figcaption>안쪽 스크레이프와 바깥 프로브가 갈리는 순간</figcaption>
</figure>

인증서는 `probe_ssl_earliest_cert_expiry - time() < 86400 * 30`으로 만료 30일 전에 알린다.

## Counter와 rate

대상이 제대로 응답해도 Prometheus는 점과 점 사이의 일을 모른다. 받는 것은 스크레이프 순간의 숫자라서, 숫자의 종류에 따라 점 사이의 일이 남기도 하고 사라지기도 한다.

- Gauge: 지금 값. 오르내린다. 큐 길이, 메모리 사용량.
- Counter: 지금까지 쌓인 값. 늘기만 하고 프로세스가 재시작할 때만 0으로 돌아간다. 처리한 요청 수.

아래 그림은 같은 요청 흐름을 Gauge와 Counter로 차례로 내보낸다. 15초와 30초 수집 사이의 9초짜리 몰림이 아래 그래프에 남는지 비교한다.

<figure class="fig" data-figure="prometheus-gauge-counter">
  <figcaption>같은 요청을 Gauge와 Counter로 내보냈을 때 남는 값</figcaption>
</figure>

"지난 1초 요청 수"를 Gauge로 내보내면 15초와 30초에 찍힌 값이 둘 다 평소 수준이라 몰림이 사라진다. Counter는 두 수집 사이에 늘어난 양이 다음 값에 그대로 실려서, Gauge가 **수집 순간의 값**만 넘기는 것과 달리 쌓인 양을 놓치지 않는다.

Counter는 기울기로 읽는다. `rate()`는 범위 안 샘플의 증가량을 초로 나눠 초당 증가량을 낸다. 값이 줄어든 지점은 재시작으로 보고 이어 붙인다.

```promql
rate(http_requests_total{job="api"}[5m])
```

rate 값은 범위 전체의 평균이다. `[5m]`이면 9초 동안 초당 90건 늘어난 몰림(810건)이 300초에 퍼져 초당 2.7건 오른 것으로만 보인다. 범위를 줄이면 몰림이 살아나지만, 범위 안에 샘플이 두 개는 있어야 해서 15초 수집이면 `[30s]` 아래로는 값이 빈다.

평균에 묻히는 것은 몰림만이 아니다. 응답 시간도 평균 내면 소수의 느린 요청이 묻힌다.

## Histogram

평균 응답 시간이 0.12초여도 100건 중 1건은 1초 가까이 걸릴 수 있다. 이런 꼬리는 백분위수로 본다. p99는 요청을 빠른 순으로 줄 세웠을 때 99% 지점의 값이다.

Histogram은 응답 시간을 구간(bucket)별로 센다. 버킷마다 "이 값 이하인 요청 수"를 누적하는 Counter라서, 0.31초 걸린 요청은 `le="0.5"`, `le="1"`, `le="+Inf"` 세 버킷을 하나씩 올린다.

```text
http_request_duration_seconds_bucket{le="0.1"}  700
http_request_duration_seconds_bucket{le="0.25"} 900
http_request_duration_seconds_bucket{le="0.5"}  970
http_request_duration_seconds_bucket{le="1"}    995
http_request_duration_seconds_bucket{le="+Inf"} 1000
http_request_duration_seconds_sum   118.5
http_request_duration_seconds_count 1000
```

아래 그림처럼 99% 선은 0.5초와 1초 버킷 사이에 걸린다(요청 1,000건은 설명용 값이다).

<figure class="fig" data-figure="prometheus-histogram">
  <figcaption>응답 시간 버킷과 p99</figcaption>
</figure>

`histogram_quantile`은 버킷 안에 요청이 고르게 퍼져 있다고 보고 선형으로 나눈다. 990번째 요청은 0.5초 버킷(970건)과 1초 버킷(995건) 사이 25건 중 20번째라서 이렇게 계산한다.

```text
0.5 + 0.5 × 20/25 = 0.9초
```

경계 사이는 추정값이고, p99가 `+Inf` 버킷에 걸리면 얼마나 느린지 알 수 없다. 그래서 경계는 목표 응답 시간(예: 0.3초) 근처에 촘촘히 둔다.

대가는 시계열 수다. 위 Histogram은 라벨 조합마다 시계열 7개(버킷 5개, sum, count)를 만든다. 경로 20개, 상태 코드 5개, 파드 3개면 300개 조합이라 2,100개가 된다. 요청 ID나 사용자 ID처럼 값이 끝없는 것을 라벨로 붙이면 안 되는 이유다.

p99가 목표를 넘어도 Prometheus는 그 값을 TSDB에 적을 뿐 아무도 부르지 않는다. 사람을 부르는 일은 알림 규칙이 맡는다.

## 알림 규칙과 Alertmanager

알림 규칙은 PromQL 조건 하나와 `for` 하나다. Prometheus는 규칙을 기본 1분마다 평가한다. 조건이 처음 참이 되면 대기(pending), `for` 동안 계속 참이면 발생(firing)이 되어 Alertmanager로 간다.

```yaml
- alert: HighErrorRate
  expr: |
    sum(rate(http_requests_total{code=~"5.."}[5m]))
      / sum(rate(http_requests_total[5m])) > 0.05
  for: 5m
```

아래 그림은 같은 30분을 for 없음과 for 5m으로 차례로 보여 준다. 2분짜리 튐과 10분짜리 장애에 Slack 알림이 몇 개, 언제 오는지 비교한다.

<figure class="fig" data-figure="prometheus-for">
  <figcaption>for가 없을 때와 5분일 때 같은 오류율에서 오는 알림</figcaption>
</figure>

for가 없으면 2분짜리 튐에도 발생과 해소 알림이 온다. for 5m을 두면 튐은 pending에서 끝나는 대신 장애도 5분 늦게 알린다. 그래서 for는 **그만큼 이어지면 사람이 움직여야 하는 시간**으로 정한다.

규칙은 대상마다 따로 알림을 만든다. 노드 여덟 대가 물린 스위치가 죽으면 HostDown 알림이 여덟 개다. Alertmanager는 이 알림을 묶고, 기다리고, 받을 곳을 골라 보낸다.

- `group_by`: 같은 라벨 값을 가진 알림을 한 메시지로 묶는다.
- `group_wait`(기본 30초): 새 묶음의 첫 알림이 오면 같은 묶음이 더 올 때까지 기다렸다 보낸다.
- `repeat_interval`(기본 4시간): 해결되지 않은 알림을 다시 보내는 간격이다.

아래 그림처럼 HostDown 여덟 개는 메시지 하나가 되고, 인증서 알림은 경로 규칙에 따라 다른 채널로 간다.

<figure class="fig" data-figure="prometheus-alertmanager">
  <figcaption>알림을 묶고 경로를 골라 보내는 Alertmanager</figcaption>
</figure>

원인 알림이 떠 있는 동안 그 결과 알림은 `inhibit_rules`로 막는다. 아래 설정이면 SwitchDown이 뜬 랙의 HostDown은 보내지 않아 스위치 알림만 남는다.

```yaml
inhibit_rules:
  - source_matchers: ['alertname = "SwitchDown"']
    target_matchers: ['alertname = "HostDown"']
    equal: [rack]
```

## TSDB와 장기 보관

알림 규칙과 rate는 Prometheus 자기 디스크의 데이터로 계산한다. 들어오는 샘플은 메모리에 쌓이며 장애에 대비해 WAL(write-ahead log) 파일에 먼저 적히고, 2시간마다 디스크 블록 하나로 굳는다. 보관 기간은 기본 15일이고, 샘플 하나는 평균 1~2바이트다.

```text
디스크 = 보관 초 × 초당 샘플 수 × 샘플당 바이트
       = 1,296,000 (15일) × 13,333 (시계열 20만 개를 15초마다) × 2
       ≈ 35GB
```

이 저장소는 묶이지도 복제되지도 않는다. 디스크 하나에 15일만 남고, 두 클러스터를 한 그래프에 그릴 수도 없다. Thanos는 완성된 2시간 블록을 S3 같은 객체 저장소(용량 걱정 없이 파일을 쌓는 저장소)로 올리고, 여러 Prometheus와 저장소를 하나처럼 조회하게 한다.

- **sidecar**: Prometheus 옆에서 블록을 올리고, 최근 데이터 조회에 답한다.
- **store gateway**: 객체 저장소의 블록으로 답한다.
- **query**: 둘의 결과를 합치고 중복을 지운다.
- **compactor**: 블록을 합치고 해상도를 낮춘 사본을 만든다(다운샘플링). 하나만 띄운다.

아래 그림처럼 query는 최근 구간은 sidecar에, 그 이전은 store gateway에 묻는다.

<figure class="fig" data-figure="prometheus-thanos">
  <figcaption>두 클러스터의 Prometheus와 Thanos</figcaption>
</figure>

15초 원본이면 시계열 하나가 1년에 약 210만 개 샘플이라 1년 그래프가 열리지 않는다. compactor는 40시간이 지난 원본에서 5분 해상도 사본을, 10일이 지난 것에서 1시간 해상도 사본을 만든다. 1시간 해상도면 1년이 8,760개다.

다운샘플링은 공간을 줄이지 않는다. 원본 옆에 사본이 둘 더 생겨 최대 3배까지 늘고, 공간은 해상도별 보관 기간(예: 원본 30일, 5분 180일, 1시간 2년)으로 줄인다.

## 참고

- [Prometheus — Overview](https://prometheus.io/docs/introduction/overview/)
- [Prometheus — FAQ (pull과 push)](https://prometheus.io/docs/introduction/faq/)
- [Prometheus — Configuration](https://prometheus.io/docs/prometheus/latest/configuration/configuration/)
- [Prometheus — Jobs and instances (up, scrape_*)](https://prometheus.io/docs/concepts/jobs_instances/)
- [Prometheus — Metric types](https://prometheus.io/docs/concepts/metric_types/)
- [Prometheus — Query functions (rate, histogram_quantile)](https://prometheus.io/docs/prometheus/latest/querying/functions/)
- [Prometheus — Histograms and summaries](https://prometheus.io/docs/practices/histograms/)
- [Prometheus — Metric and label naming](https://prometheus.io/docs/practices/naming/)
- [Prometheus — Alerting rules](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/)
- [Prometheus — Storage](https://prometheus.io/docs/prometheus/latest/storage/)
- [Alertmanager — Configuration](https://prometheus.io/docs/alerting/latest/configuration/)
- [client_python](https://prometheus.github.io/client_python/)
- [blackbox_exporter](https://github.com/prometheus/blackbox_exporter)
- [windows_exporter](https://github.com/prometheus-community/windows_exporter)
- [Thanos — Sidecar](https://thanos.io/tip/components/sidecar.md/)
- [Thanos — Compactor](https://thanos.io/tip/components/compact.md/)
- [Thanos — Querier](https://thanos.io/tip/components/query.md/)
- 원글: [Prometheus Client](https://kimjanghyun1010.tistory.com/69), [blackbox exporter 배포 및 alertmanager slack 설정](https://kimjanghyun1010.tistory.com/50), [Prometheus (Windows exporter)](https://kimjanghyun1010.tistory.com/56), [GPU Exporter (/w windows)](https://kimjanghyun1010.tistory.com/96), [Prometheus Loki](https://kimjanghyun1010.tistory.com/62), [Thanos](https://kimjanghyun1010.tistory.com/66)
