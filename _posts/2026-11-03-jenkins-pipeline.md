---
title: Jenkins 파이프라인
description: push 하나가 컨트롤러의 큐와 Jenkinsfile 해석을 거쳐 에이전트 파드에서 이미지가 되기까지, 칸마다 어디서 어떤 권한으로 도는지 따라간다.
date: 2026-11-03 12:00:00 +0900
series: CI/CD와 IaC
tags: [jenkins, ci, groovy, kubernetes, kaniko]
scripts: [figures/jenkins-pipeline.js]
---

## 요약

- Jenkins 본체(컨트롤러)는 빌드 순서를 정하고 결과를 기록할 뿐 직접 빌드하지 않는다. 빌드는 미리 붙여 둔 빌드용 서버가 아니라 빌드마다 새로 띄우는 작업용 컨테이너에서 돈다. 그래서 빌드용 서버가 비기를 기다리던 시간이 컨테이너를 띄우는 15초로 바뀐다. 대신 동시에 띄울 수 있는 컨테이너 수의 상한이 새 한계가 된다.
- 빌드 순서를 적은 코드(Jenkinsfile)는 빌드가 몇 개든 모두 컨트롤러 한 곳에서 해석된다. 그래서 큰 파일을 읽고 계산하는 것 같은 무거운 일은 명령으로 바꿔 작업용 컨테이너에서 돌린다.
- 작업용 컨테이너로 가는 명령은 컨트롤러가 글자를 다 채운 뒤 보낸다. 이때 비밀번호를 명령 글자에 미리 채우면, 실행 중인 프로그램 목록(`ps`)을 보는 사람에게 그대로 보인다. 그래서 명령에는 비밀값의 이름만 적어 보내고, 값은 작업용 컨테이너가 실행하는 순간 채운다.
- 배포할 프로그램은 실행에 필요한 파일을 한데 묶은 이미지로 만든다. 이 일은 작업용 컨테이너 안에서 도구 하나(kaniko)가 맡는다. kaniko는 만드는 도중 자기 컨테이너의 파일을 지우므로, 소스를 둔 작업 폴더가 같은 컨테이너에 있으면 지울 대상에서 빼 둔다.
- 모든 빌드가 같이 쓰는 공용 빌드 코드(Shared Library)는 보안 제한 없이 컨트롤러에서 돈다. 그래서 그 저장소에 코드를 올릴 수 있는 사람은 Jenkins 관리자와 같은 권한을 갖는다.

## 전체 구조

Jenkins는 코드가 Git에 올라올 때마다 테스트하고, 컨테이너 이미지를 만들어 배포까지 자동으로 잇는 서버다. 컨테이너 이미지는 프로그램과 실행에 필요한 파일을 한데 묶은 꾸러미다. 빌드 순서는 저장소 안의 Jenkinsfile에 Groovy라는 프로그래밍 언어로 적는다.

여기서 Jenkins는 쿠버네티스 위에서 돈다. 노드는 서버 한 대, 파드는 컨테이너를 묶은 실행 단위다. 쿠버네티스 구성 요소의 기본 동작은 [쿠버네티스 구조]({{ site.baseurl }}{% post_url 2026-10-28-k8s-architecture %})에 정리했다.

- **Git 서버**: 새 코드가 올라오면 webhook(Jenkins로 보내는 HTTP 요청)으로 알린다.
- **컨트롤러(controller)**: 빌드를 대기 줄(큐)에 넣고, Jenkinsfile을 해석해 순서를 정하고, 로그와 결과를 기록한다.
- **에이전트 파드**: 컨트롤러가 보낸 셸 명령(터미널에 치는 명령)을 실제로 실행한다. 빌드마다 새로 뜨고 끝나면 지워진다.
- **kaniko**: 에이전트 파드 안에서 컨테이너 이미지를 만들어 이미지 저장소로 올리는 도구다.
- **레지스트리**: 완성된 이미지를 보관하는 이미지 저장소다.
- **Shared Library**: 여러 서비스의 Jenkinsfile이 같이 부르는 빌드 코드를 담은 Git 저장소다. 아래 흐름 밖에 있고, 컨트롤러가 Jenkinsfile을 해석할 때 받아 온다.

```flow
Git 서버 → 컨트롤러 → 에이전트 파드 → kaniko → 레지스트리
```

화살표는 빌드 요청이 넘어가는 길이고, 마지막 칸에서는 완성된 이미지가 넘어간다. 아래 그림처럼 커밋 하나가 배포되는 동안 컨트롤러는 순서만 정하고, 빌드와 이미지 올리기와 배포는 에이전트 파드 안에서 돈다.

<figure class="fig" data-figure="jenkins-pipeline-flow">
  <figcaption>커밋 하나가 컨트롤러와 에이전트 파드를 거쳐 배포되는 길</figcaption>
</figure>

1. 큐와 실행기: 빌드가 돌 칸(실행기)이 빌 때까지 기다리는 자리.
2. Jenkinsfile 해석: 컨트롤러의 Groovy와 에이전트로 가는 `sh`.
3. sh와 비밀값: 명령 문자열이 완성되는 자리.
4. 파드 에이전트와 kaniko: 파드 안에서 이미지를 만드는 자리.
5. Shared Library와 권한: 공통 코드와 그 코드를 고칠 권한.

## 큐와 실행기

빌드 하나를 돌리는 칸을 실행기(executor)라 한다. 칸이 모자라면 빌드는 큐에서 "Waiting for next available executor"를 띄우고 기다린다.

컨트롤러에도 실행기를 둘 수 있지만 0개로 둔다. 컨트롤러에서 도는 빌드는 Jenkins 프로세스와 같은 권한으로 컨트롤러의 파일 시스템(`JENKINS_HOME`)에 접근하기 때문이다. 쿠버네티스에 Jenkins를 설치하는 헬름 차트도 기본값이 이렇다.

```yaml
controller:
  numExecutors: 0
```

에이전트를 붙이는 방식은 둘이다.

- 고정 에이전트: VM 몇 대를 미리 붙여 둔다. 실행기 수가 정해져 있다.
- 파드 에이전트: 빌드가 큐에 들어오면 Kubernetes 플러그인이 파드를 띄우고, 끝나면 지운다.

아래 그림은 빌드 5개가 몰릴 때 고정 에이전트 2대와 파드 에이전트를 차례로 보여 준다. 마지막 빌드가 끝나는 시각을 견준다.

<figure class="fig" data-figure="jenkins-pipeline-agents">
  <figcaption>빌드 5개가 몰릴 때 고정 에이전트와 파드 에이전트 (빌드 40초, 파드 생성 15초는 가정값)</figcaption>
</figure>

고정 에이전트 2대면 셋째 빌드부터 큐에서 기다려 마지막 빌드가 120초에 끝난다. 파드 에이전트는 빌드마다 파드 생성 15초를 치르지만 다섯이 같이 돌아 55초에 끝난다. 마지막 빌드가 큐에서 기다린 80초가 파드 생성 15초로 바뀐 셈이다.

파드 에이전트에도 천장이 있다. 헬름 차트는 에이전트 파드 수 상한 `containerCap`을 10으로 두어 열한째 빌드부터 다시 큐에서 기다린다. 노드에 자리가 없으면 파드가 Pending으로 남아, 큐 대기가 노드 대기로 바뀔 뿐이다.

## Jenkinsfile 해석

실행기를 얻은 빌드는 컨트롤러가 Jenkinsfile을 해석하면서 시작된다. 에이전트가 수백 개여도 해석하는 곳은 컨트롤러 하나라, 빌드 10개가 같이 30초짜리 파싱을 Groovy로 하면 컨트롤러 JVM 하나가 300초어치 일을 떠안는다.

Jenkins는 Jenkinsfile을 CPS(continuation-passing style)로 바꿔 컨트롤러에서 실행한다. CPS는 "다음에 할 일"을 값으로 들고 다니게 코드를 바꾸는 방식이라, 실행 중인 상태를 `program.dat`에 저장했다가 컨트롤러가 재시작되면 멈춘 자리부터 잇는다.

Jenkinsfile 안에서도 Groovy와 Jenkins 스텝은 도는 자리가 다르다.

- `def`, `if`, `each`, 클로저: Groovy 코드다. 컨트롤러가 직접 돌린다.
- `sh`, `writeFile`, `withCredentials`: Jenkins 스텝이다. 명령과 파일에 관한 일은 에이전트에서 한다.

아래 그림은 같은 JSON 파싱을 Groovy와 `sh`에 맡기는 두 경우를 차례로 보여 준다. 컨트롤러 줄이 차는 시간을 견준다.

<figure class="fig" data-figure="jenkins-pipeline-cps">
  <figcaption>같은 파싱을 Groovy와 sh에 맡길 때 컨트롤러가 쓰는 시간 (시간은 대략값)</figcaption>
</figure>

Groovy로 파싱하면 30초 동안 컨트롤러가 일하고 에이전트는 기다린다. `sh`로 넘기면 같은 30초를 에이전트가 쓰고 컨트롤러는 결과 한 줄만 받는다.

```groovy
// 컨트롤러가 파일을 통째로 받아 파싱한다
def report = new groovy.json.JsonSlurper().parseText(readFile('report.json'))

// 에이전트가 읽고 결과 한 줄만 돌려준다
def failed = sh(script: "jq '.failed' report.json", returnStdout: true).trim()
```

`sh`는 명령을 에이전트에서 `nohup`(띄운 셸이 끝나도 명령이 계속 돌게 하는 도구)으로 띄우고, 컨트롤러는 그 출력 파일을 0.25초에서 15초 간격으로 읽어 온다. 그래서 컨트롤러가 재시작되는 동안에도 `make test`는 계속 돈다.

## sh와 비밀값

`sh`에 넘기는 명령 문자열은 에이전트로 가기 전에 컨트롤러의 Groovy가 완성한다. Groovy는 작은따옴표 문자열은 그대로 두고, 큰따옴표 문자열 안의 `${}` 자리는 값으로 채운다. 아래 그림처럼 큰따옴표 안의 `${TOKEN}`은 컨트롤러를 떠나기 전에 실제 비밀값이 된다.

<figure class="fig" data-figure="jenkins-pipeline-quote">
  <figcaption>따옴표에 따라 비밀값을 푸는 자리</figcaption>
</figure>

값이 명령 문자열에 박히면 셸 프로세스의 인자로 복사돼, 프로세스 목록을 보여 주는 `ps`로 누구나 볼 수 있다. 작은따옴표면 `$TOKEN` 글자가 그대로 가고, 에이전트의 셸이 `withCredentials`가 넣어 둔 환경 변수에서 값을 읽는다.

```groovy
withCredentials([string(credentialsId: 'registry-token', variable: 'TOKEN')]) {
  sh "curl -H 'Authorization: Bearer ${TOKEN}' https://registry.example.com/v2/"  // 값이 박혀서 간다
  sh 'curl -H "Authorization: Bearer $TOKEN" https://registry.example.com/v2/'    // 셸이 환경 변수에서 푼다
}
```

Jenkins는 큰따옴표로 비밀값을 넘긴 스텝을 찾아 콘솔에 `A secret was passed to "sh" using Groovy String interpolation` 경고를 남긴다. 사용자가 넣은 빌드 파라미터를 큰따옴표로 끼우는 것도 같은 문제다. 값에 `; rm -rf ~`가 들어 있으면 에이전트의 셸이 그대로 실행한다.

## 파드 에이전트와 kaniko

완성된 명령은 에이전트 파드에서 돈다. 그런데 거기서 `docker build`를 부르면 `Cannot connect to the Docker daemon`이 뜬다. 쿠버네티스 노드는 containerd 같은 런타임으로 컨테이너를 띄우고, 이미지 빌드를 맡길 Docker 데몬은 없다.

Kubernetes 플러그인은 빌드마다 에이전트 파드를 만들고, kaniko, kubectl 같은 도구를 같은 파드의 컨테이너로 더한다. 아래 그림처럼 단계마다 `container()`로 실행할 컨테이너를 고른다.

<figure class="fig" data-figure="jenkins-pipeline-pod">
  <figcaption>빌드마다 생기고 지워지는 에이전트 파드</figcaption>
</figure>

컨테이너가 달라도 소스가 그대로 보이는 것은 workspace 볼륨 덕분이다. 파드가 뜰 때 노드 디스크에 만드는 빈 폴더(`emptyDir`)를 모든 컨테이너가 `/home/jenkins/agent`에 마운트한다. 빌드가 끝나면 이 폴더도 파드와 함께 지워진다.

노드의 `docker.sock`을 마운트하면 되지 않나 싶지만, 그 소켓을 쥔 파드는 노드의 root와 같다. kaniko는 데몬 없이 컨테이너 안에서 이미지를 만든다.

- 베이스 이미지(`FROM`)의 파일 시스템을 자기 컨테이너의 루트에 푼다.
- Dockerfile 명령을 하나씩 직접 실행하고, 명령마다 바뀐 파일을 스냅샷으로 떠 레이어를 만든다.
- 다 만든 이미지를 레지스트리로 바로 push한다.

자기 루트를 빌드 대상으로 쓰므로 kaniko는 빌드 중에 `/kaniko`와 마운트된 경로를 뺀 나머지를 지운다. 파드에서는 workspace가 마운트된 볼륨이라 안전하다. 사이드카를 붙일 수 없는 ECS Fargate 에이전트처럼 에이전트와 kaniko가 한 컨테이너에서 돌면, 아래 그림의 마지막 장면처럼 workspace까지 지워진다.

<figure class="fig" data-figure="jenkins-pipeline-kaniko">
  <figcaption>docker build, kaniko, 한 컨테이너에서 도는 kaniko</figcaption>
</figure>

이때는 `--ignore-path=/home/jenkins`로 workspace를 지울 대상에서 뺀다.

## Shared Library와 권한

kaniko 옵션과 파드 템플릿은 서비스마다 같다. 서비스 20개의 Jenkinsfile에 복사해 두면 옵션 하나를 바꾸는 데 PR 20개가 든다. Shared Library는 이런 파이프라인 코드를 담는 별도 Git 저장소이고, `vars/buildApp.groovy`에 둔 함수는 Jenkinsfile에서 `buildApp()`으로 부른다.

```groovy
// vars/buildApp.groovy
def call(String image) {
  container('kaniko') {
    sh "/kaniko/executor --context=dir://${env.WORKSPACE} --destination=${image}"
  }
}
```

라이브러리는 Jenkinsfile을 컴파일할 때 받아 온다. `@Library('pipeline-lib@v1.3') _`처럼 버전을 적으면 그 태그에 고정하고, 적지 않으면 기본 버전을 쓴다. 아래 그림처럼 라이브러리를 한 번 고치면 버전을 고정하지 않은 서비스에 다음 빌드부터 반영된다.

<figure class="fig" data-figure="jenkins-pipeline-library">
  <figcaption>서비스 Jenkinsfile이 부르는 Shared Library</figcaption>
</figure>

라이브러리 코드도 Groovy라 컨트롤러에서 돈다. Jenkinsfile은 안전하다고 정해 둔 메서드만 허락하는 샌드박스(Groovy sandbox) 안에서 돌지만, Manage Jenkins에 등록한 글로벌 라이브러리는 샌드박스 밖에서 Jenkins 내부 API를 제한 없이 부른다.

헬름 차트의 기본 권한 설정은 `loggedInUsersCanDoAnything`이라, 로그인만 하면 운영 배포 Job도 고칠 수 있다. Role-based Authorization Strategy 플러그인은 정규식 패턴에 맞는 폴더에만 역할을 건다. `DEV.*`는 `DEVOPS` 폴더에도 맞으므로 끝을 막은 `DEV($|/.*)` 꼴로 쓴다.

아래 그림처럼 역할 표가 developer를 `DEV` 폴더에 묶어도, 표 밖에서 권한이 생기는 자리가 있다.

<figure class="fig" data-figure="jenkins-pipeline-rbac">
  <figcaption>폴더 패턴으로 나눈 역할 표와 그 밖의 권한</figcaption>
</figure>

- 글로벌 라이브러리: 그 저장소에 push할 수 있으면 Jenkins에 무제한 접근한다. 브랜치 보호와 리뷰를 걸고, 서비스는 태그로 버전을 고정한다.
- `Job/Configure`: `Run/Replay`를 포함한다. Replay는 Jenkinsfile을 고쳐 그 자리에서 다시 돌리는 기능이라, 그 Job의 자격증명으로 아무 코드나 돌릴 수 있다.
- 자격증명 범위: 전역이 아니라 폴더 단위로 둬서, 운영 kubeconfig가 개발 폴더 Job에 보이지 않게 한다.

## 참고

- [Jenkins — Pipeline Best Practices](https://www.jenkins.io/doc/book/pipeline/pipeline-best-practices/)
- [Jenkins — Pipeline CPS Method Mismatches](https://www.jenkins.io/doc/book/pipeline/cps-method-mismatches/)
- [Jenkins — Using a Jenkinsfile (string interpolation, credentials)](https://www.jenkins.io/doc/book/pipeline/jenkinsfile/)
- [Jenkins — Extending with Shared Libraries](https://www.jenkins.io/doc/book/pipeline/shared-libraries/)
- [Jenkins — In-process Script Approval](https://www.jenkins.io/doc/book/managing/script-approval/)
- [Jenkins — Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/)
- [Jenkins — Permissions](https://www.jenkins.io/doc/book/security/access-control/permissions/)
- [durable-task plugin — BourneShellScript.java](https://github.com/jenkinsci/durable-task-plugin/blob/master/src/main/java/org/jenkinsci/plugins/durabletask/BourneShellScript.java)
- [workflow-durable-task-step plugin — DurableTaskStep.java](https://github.com/jenkinsci/workflow-durable-task-step-plugin/blob/master/src/main/java/org/jenkinsci/plugins/workflow/steps/durable_task/DurableTaskStep.java)
- [Jenkins plugin — Kubernetes](https://plugins.jenkins.io/kubernetes/)
- [Jenkins plugin — Role-based Authorization Strategy](https://plugins.jenkins.io/role-strategy/)
- [Jenkins Helm chart — values.yaml](https://github.com/jenkinsci/helm-charts/blob/main/charts/jenkins/values.yaml)
- [amazon-ecs-plugin #331 — Add support for Sidecars in ECS Template](https://github.com/jenkinsci/amazon-ecs-plugin/issues/331)
- [Groovy — Syntax (strings)](https://groovy-lang.org/syntax.html#all-strings)
- [Kubernetes — Migrating from dockershim](https://kubernetes.io/docs/tasks/administer-cluster/migrating-from-dockershim/)
- [GoogleContainerTools/kaniko](https://github.com/GoogleContainerTools/kaniko)
- 원글: [Jenkinsfile 작성법](https://kimjanghyun1010.tistory.com/17), [Jenkins Shared Library (w/ kaniko)](https://kimjanghyun1010.tistory.com/79), [Jenkins Pipeline간 전역변수 사용(w/ Shared Libray)](https://kimjanghyun1010.tistory.com/81), [Jenkins Chain Job, Artifact](https://kimjanghyun1010.tistory.com/80), [Jenkins RBAC(w/ helm chart)](https://kimjanghyun1010.tistory.com/82), [Jenkins ECS slave (w/ kaniko)](https://kimjanghyun1010.tistory.com/83)
