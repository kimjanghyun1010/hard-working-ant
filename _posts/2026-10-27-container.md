---
title: 컨테이너 이해하기
description: 컨테이너는 호스트 커널을 같이 쓰는 프로세스 하나다. 런타임이 namespace와 cgroup, OverlayFS로 이 프로세스를 세우는 과정과 커널 공유의 한계를 정리한다.
date: 2026-10-27 12:00:00 +0900
series: Back to the Basic
tags: [container, docker, linux, namespace, cgroup, overlayfs]
scripts: [figures/container.js, figures/container-v.js]
hero_figure: container-overview
---

## Container Process

컨테이너는 따로 떨어진 작은 서버처럼 보이지만 실제로는 호스트에서 도는 프로세스(실행 중인 프로그램) 하나다. 커널은 CPU, 메모리, 디스크를 프로그램에 나눠 주는 운영체제의 중심부로 서버마다 하나다. 컨테이너 프로세스도 호스트의 다른 프로세스와 같은 커널에 시스템 콜을 보낸다.

컨테이너 런타임은 컨테이너 프로세스를 띄우는 프로그램이고 runc, containerd, Docker가 여기에 든다. 런타임은 프로세스 하나를 띄우면서 커널 기능 몇 가지를 차례로 불러 그 프로세스가 보는 범위와 쓰는 양을 정한다.

Node.js 앱 컨테이너 `api`를 하나 띄우고 호스트에서 그 프로세스를 찾으면 이렇다.

```text
$ docker inspect -f '{{.State.Pid}}' api
4321
$ ps -o pid,ppid,comm -p 4321
  PID  PPID COMMAND
 4321  4300 node
```

컨테이너 안의 앱이 호스트에서는 PID 4321의 `node` 프로세스로 보이는 것을 알 수 있다. 부모 4300은 containerd가 띄운 shim이다. 커널 버전도 호스트와 컨테이너 안에서 같게 나온다.

```text
$ uname -r                  # 호스트
6.8.0-45-generic
$ docker exec api uname -r  # 컨테이너 안
6.8.0-45-generic
```

VM도 서버 안에 서버를 만들지만 VM마다 커널을 따로 부팅한다. 컨테이너는 서버의 커널 하나를 같이 쓰므로 커널이 각 프로세스에게 보여 주는 것과 내주는 양을 따로 정해야 한다. 보이는 범위는 다음 단계의 namespace가 정한다.

## Namespace

컨테이너 안에서 `ps`를 치면 호스트의 프로세스 수백 개 대신 자기 프로세스 몇 개만 보인다. 런타임이 namespace로 울타리를 쳐 두었기 때문이다. 이 단계에서 바뀌는 것은 프로세스가 보는 범위다.

**namespace**: 프로세스 번호, 네트워크, 호스트 이름 같은 커널 자원을 프로세스 묶음마다 따로 보이게 하는 커널 기능.

리눅스에는 마운트 목록(어느 디스크나 디렉터리가 어느 경로에 붙어 있는지, mnt), 호스트 이름(uts), 프로세스 번호(pid), 네트워크(net), 사용자 번호 UID(user) 등 8가지가 있다. 런타임은 컨테이너 프로세스를 띄우기 전에 이 울타리부터 친다.

런타임은 새 프로세스를 만드는 시스템 콜 `clone(2)`에 `CLONE_NEWPID`, `CLONE_NEWNET` 같은 플래그를 붙여 새 namespace 안에 프로세스를 낳는다. 이미 있는 namespace에는 `setns(2)`로 들어간다. 그래서 같은 프로세스와 같은 패킷이 호스트와 컨테이너 안에서 다른 번호와 장치로 보인다.

<figure class="fig" data-figure="container-ns" data-scene="1">
  <figcaption>PID namespace: 호스트의 4321이 안에서는 1</figcaption>
</figure>

안에서는 PID 1인 앱이 호스트에서는 앞 단계에서 본 PID 4321이다. namespace는 프로세스를 옮기지 않고 번호와 장치만 따로 붙인다. 그래서 호스트에서 컨테이너 안을 들여다볼 수 있다.

<figure class="fig" data-figure="container-ns" data-scene="2">
  <figcaption>network namespace: 브리지와 veth를 지나 eth0으로</figcaption>
</figure>

컨테이너는 자기만의 eth0과 IP, 포트를 갖는다. 장치도 프로세스와 같아서 호스트에서 그 namespace에 들어가 호스트의 명령으로 볼 수 있다.

```bash
lsns                           # 호스트의 namespace 목록과 첫 프로세스
nsenter -t 4321 -n ip addr     # 4321의 network namespace에서 호스트의 ip 명령 실행
```

namespace는 나눠 갖기도 한다. 쿠버네티스 파드(함께 뜨는 컨테이너 묶음) 안의 컨테이너는 network namespace를 같이 써서 사이드카(sidecar) 컨테이너가 앱에 `localhost:8080`으로 붙는다.

namespace는 보이는 것만 나누고 쓰는 양은 나누지 않는다.

## cgroup

한 컨테이너가 메모리를 다 쓰면 옆 컨테이너도 같이 모자란다. 이 단계에서는 프로세스가 쓸 수 있는 양이 정해진다.

**cgroup**(control group): 프로세스 묶음이 쓰는 CPU, 메모리, I/O, 프로세스 수를 재고 막는 커널 기능.

커널은 cgroup을 `/sys/fs/cgroup` 아래 디렉터리로 보여 준다. 디렉터리 하나가 cgroup 하나이고 그 안의 파일에 값을 쓰면 제한이 걸린다.

```bash
mkdir /sys/fs/cgroup/demo
echo 512M > /sys/fs/cgroup/demo/memory.max            # 메모리 상한
echo "30000 100000" > /sys/fs/cgroup/demo/cpu.max     # 100ms마다 30ms
echo 100 > /sys/fs/cgroup/demo/pids.max               # 프로세스 100개까지
echo $$ > /sys/fs/cgroup/demo/cgroup.procs            # 지금 셸을 넣는다
```

이후 fork(프로세스가 자기를 복제해 자식을 만드는 호출)한 자식은 부모의 cgroup에서 태어난다. 그래서 런타임이 첫 프로세스 하나만 넣어도 컨테이너 안에서 생기는 프로세스가 모두 같은 상한을 받는다.

쿠버네티스의 limit도 이 파일에 적힌다. 파드 cgroup은 kubelet(쿠버네티스 노드, 즉 서버마다 돌며 파드를 띄우는 에이전트)이 만든다. 컨테이너 cgroup은 containerd가 부른 runc가 만든다. containerd는 kubelet의 요청을 받아 runc를 부르는 런타임이다. runc는 PID를 먼저 넣고 상한을 쓴 뒤에 앱을 시작한다.

<figure class="fig" data-figure="container-cgroup" data-scene="1">
  <figcaption>디렉터리 하나가 cgroup 하나</figcaption>
</figure>

노드에는 `kubepods.slice` 아래 파드 cgroup, 그 아래 컨테이너 cgroup이 생긴다. 부모의 상한은 자식 전체에 걸려서 파드 cgroup의 상한이 컨테이너들의 합을 한 번 더 막는다.

<figure class="fig" data-figure="container-cgroup" data-scene="3">
  <figcaption>runc가 PID를 넣고 상한을 쓴 뒤에 앱을 시작한다</figcaption>
</figure>

보통 상한은 앱이 뜬 뒤에 걸린다고 생각하지만 runc는 앱을 시작하기 전에 PID부터 `cgroup.procs`에 넣는다. 이때부터 커널이 그 프로세스의 사용량을 그 cgroup에 합산한다. limit이 memory 1Gi, cpu 1이면 `memory.max`에 `1073741824`, `cpu.max`에 `100000 100000`이 적히고 그다음에야 앱이 시작된다. 그래서 앱이 처음 쓰는 메모리부터 상한 안에서 잰다.

`pids.max`는 자기를 끝없이 복제하는 fork 폭탄이 노드의 PID를 바닥내는 것을 막는다. CPU 상한의 쓰로틀링은 [CPU 이해하기]({{ site.baseurl }}{% post_url 2026-10-25-k8s-cpu-request-limit %}), 메모리 상한의 OOM은 [메모리 이해하기]({{ site.baseurl }}{% post_url 2026-10-26-memory %})에 정리했다.

울타리를 치고 양을 정해도 프로세스는 아직 호스트의 파일을 본다.

## Image Layer

컨테이너의 최상위 폴더(/, 루트)에는 이미지의 OS 파일과 앱이 깔려 있어야 한다. 이 파일을 컨테이너마다 통째로 복사하면 컨테이너 백 개에 백 벌이 든다.

그래서 이미지는 변경분을 쌓은 묶음으로 둔다.

**이미지 레이어**: 파일 시스템 변경분을 하나로 묶은 읽기 전용 tar 파일. 여러 컨테이너와 이미지가 같이 읽는다.

Dockerfile에서는 `RUN`, `COPY`, `ADD`가 레이어를 하나씩 만든다.

```dockerfile
FROM node:22-slim
COPY package*.json /app/
RUN cd /app && npm ci
COPY . /app/
CMD node /app/server.js
```

<figure class="fig" data-figure="container-layers" data-scene="1">
  <figcaption>파일을 바꾸는 명령마다 레이어 하나</figcaption>
</figure>

`CMD`는 파일을 바꾸지 않고 실행할 명령이라는 설정만 바꾸므로 레이어를 만들지 않는다. 레이어는 디스크에 놓이고 OverlayFS 단계에서 lowerdir가 된다. 컨테이너가 쓴 파일도 같은 디스크에 놓인다.

<figure class="fig" data-figure="container-layers" data-scene="2">
  <figcaption>이미지 둘이 베이스 한 벌을 같이 쓴다</figcaption>
</figure>

레이어는 읽기 전용이라 여러 이미지가 같이 읽어도 된다. 그래서 베이스가 같은 이미지 둘은 베이스 레이어를 디스크에 한 벌만 둔다.

빌드 캐시도 레이어 단위다. 어떤 명령의 입력이 바뀌면 그 레이어와 위의 레이어를 전부 다시 만든다. 위처럼 `package.json`을 먼저 복사해 `npm ci`를 돌리면 소스만 고쳤을 때 의존성 설치를 건너뛴다.

레이어는 지운 파일도 변경분으로 적는다. 이름 앞에 `.wh.`를 붙인 빈 파일(화이트아웃, whiteout)을 남기는 방식이다. 보통 다음 `RUN`에서 파일을 지우면 이미지가 준다고 생각하지만 화이트아웃만 하나 더 쌓이고 이미지는 줄지 않는다. 앞 레이어에 받은 파일이 그대로 남아 있기 때문이다. 받은 파일은 같은 `RUN` 안에서 지운다.

레이어는 여러 장의 변경분인데 프로세스가 보는 /는 하나여야 한다.

## OverlayFS

레이어를 겹쳐 하나의 /로 보여 주는 일은 커널 기능 OverlayFS가 한다.

OverlayFS는 디렉터리 세 개를 겹쳐 동작한다.

- lowerdir: 이미지 레이어들. 읽기 전용이다.
- upperdir: 컨테이너마다 하나씩 올리는 빈 쓰기 레이어. 고친 파일이 여기에 쌓인다.
- merged: 겹쳐 보이는 결과. 컨테이너의 /가 여기다.

같은 이름이 여러 레이어에 있으면 위 레이어의 파일이 보인다.

<figure class="fig" data-figure="container-overlay" data-scene="1">
  <figcaption>읽기: lowerdir 파일을 그대로 읽는다</figcaption>
</figure>

읽을 때는 upperdir부터 찾아 내려간다. 고친 적 없는 파일은 upperdir에 없으므로 이미지 레이어의 파일을 복사 없이 그대로 읽는다.

<figure class="fig" data-figure="container-overlay" data-scene="2">
  <figcaption>고치기: upperdir로 복사한 뒤 바꾼다</figcaption>
</figure>

고치면 파일을 upperdir로 복사(copy-up)한 뒤 바꾼다. 그 뒤로 merged에는 upperdir의 사본이 보이고 아래 원본은 가려진다.

<figure class="fig" data-figure="container-overlay" data-scene="3">
  <figcaption>지우기: 화이트아웃이 old.log를 가린다</figcaption>
</figure>

지우면 upperdir에 화이트아웃을 만든다. 보통 컨테이너 안에서 파일을 고치면 이미지가 바뀐다고 생각하지만 lowerdir는 고치거나 지울 때도 바뀌지 않는다. 그래서 컨테이너 백 개가 레이어 한 벌을 같이 읽는다. 바뀐 것은 모두 upperdir에 있고 그 목록은 바로 볼 수 있다.

```bash
docker diff <컨테이너>    # upperdir의 변경 목록
```

## Root Switch

프로세스의 /는 merged가 준비된 뒤에도 호스트의 /를 그대로 가리킨다. 런타임은 앱을 실행하기 전에 프로세스의 루트를 merged로 바꾼다.

가장 단순한 `chroot(2)`는 `/`로 시작하는 경로를 풀 때의 출발점 하나만 바꾼다. chroot가 현재 디렉터리(cwd)를 바꾸지 않아서 안쪽 디렉터리로 chroot를 한 번 더 하면 지금 있는 디렉터리가 새 루트 바깥에 남는다.

<figure class="fig" data-figure="container-root" data-scene="1">
  <figcaption>chroot: 위로 가는 길이 남는다</figcaption>
</figure>

바깥에 남은 cwd에서 `..`를 따라 올라가면 진짜 /에 닿는다. 보통 chroot로 루트를 바꾸면 그 안에 갇힌다고 생각하지만 매뉴얼은 보안 목적으로 쓰지 말라고 경고한다.

```c
mkdir(".out", 0755);
chroot(".out");              // 루트만 안쪽으로 옮기고 cwd는 바깥에 둔다
chdir("../../../../..");     // 새 루트를 지나치지 않으니 진짜 /까지 오른다
chroot(".");
execl("/bin/sh", "sh", NULL);
```

`pivot_root(2)`는 경로의 출발점이 아니라 mount namespace의 루트 마운트 자체를 바꾼다. 새 루트를 /로 올리고 옛 루트를 그 아래로 내린다.

<figure class="fig" data-figure="container-root" data-scene="2">
  <figcaption>pivot_root: 위로 가는 길이 없다</figcaption>
</figure>

옛 루트를 떼어 내면 위로 올라갈 마운트가 남지 않는다. runc도 `pivot_root`로 옮긴 뒤 옛 루트를 떼어 낸다.

## PID 1

루트를 바꾼 뒤 런타임이 실행한 앱은 PID namespace의 첫 프로세스다. 그 안에서 PID 1이 되고 init(부팅 때 가장 먼저 뜨는 프로세스)과 같은 규칙을 따른다.

- 바깥에서 보낸 신호(커널이 프로세스에 전하는 짧은 알림)는 PID 1이 핸들러를 등록한 것만 닿는다. 핸들러는 그 신호를 받으면 실행할 함수다. SIGKILL과 SIGSTOP만 예외로 늘 닿는다.
- 부모를 잃은 프로세스는 PID 1의 자식이 되므로 PID 1이 이들을 거둬야 좀비(끝났는데 아무도 거두지 않아 프로세스 표에 남은 항목)가 쌓이지 않는다.
- PID 1이 끝나면 커널이 namespace 안의 나머지 프로세스를 모두 끝낸다. 컨테이너의 수명이 첫 프로세스의 수명과 같은 이유다.

보통 `docker stop`을 치면 앱이 바로 끝난다고 생각하지만 핸들러 없는 앱이 PID 1이면 종료 요청(SIGTERM)이 닿지 않는다. 아래 그림처럼 앱은 그대로 돌고 기본 10초 뒤 강제 종료(SIGKILL)로 끝난다.

<figure class="fig" data-figure="container-pid1">
  <figcaption>핸들러 없는 PID 1에 docker stop을 보냈을 때</figcaption>
</figure>

## Limitations

이 구조는 컨테이너 하나가 프로세스 하나라는 장점이 있다. VM은 OS를 부팅하고 컨테이너는 프로세스 하나를 띄운다. 그래서 컨테이너가 더 빨리 뜨고 VM마다 드는 커널 메모리도 없다.

계산 속도는 둘이 거의 같다. 계산하는 명령은 CPU의 가상화 기능 덕분에 VM 안에서도 CPU에서 바로 돈다. 차이는 I/O(디스크와 네트워크 입출력) 경로, 커널 메모리, 뜨는 시간에서 난다. 이미지 레이어도 컨테이너 여럿이 한 벌을 같이 읽는다. 하지만 문제가 네 가지 있다.

- **커널 공유**: 컨테이너들이 서버의 커널 하나를 같이 써서 커널 취약점 하나가 그 서버의 모든 컨테이너에 닿는다.
- **root 권한**: user namespace를 따로 켜지 않으면 컨테이너의 root가 호스트의 root다.
- **copy-up 비용**: 이미지 안의 큰 파일을 처음 고치면 파일을 통째로 복사한 뒤에 쓴다.
- **upperdir 수명**: 컨테이너를 지우면 그 안에 쓴 파일도 함께 사라진다.

### Shared Kernel

파일 읽기 한 번이 디스크까지 가는 경로를 VM과 컨테이너에서 비교한다.

<figure class="fig" data-figure="container-stack" data-scene="1">
  <figcaption>VM: 게스트 커널을 한 번 더 거친다</figcaption>
</figure>

VM에서는 파일 읽기가 VM 안의 커널을 한 번 더 거친다. 커널이 VM마다 따로 있어서 VM 하나가 커널 메모리를 따로 쓴다.

<figure class="fig" data-figure="container-stack" data-scene="2">
  <figcaption>컨테이너: 호스트 커널로 바로 간다</figcaption>
</figure>

컨테이너에서는 서버의 커널로 바로 간다. 경로가 짧은 대신 컨테이너와 서버의 커널 사이에 게스트 커널이 없다. 울타리를 모두 친 컨테이너들도 서버의 커널 하나를 같이 쓴다. 그래서 VM보다 격리가 약하고 커널 취약점 하나가 그 서버의 모든 컨테이너에 닿는다.

### Root Privilege

user namespace는 안의 root(UID 0)를 호스트의 권한 없는 UID로 옮겨 적는다. Docker와 쿠버네티스는 이 namespace를 기본으로 만들지 않는다. 따로 켜지 않으면 컨테이너의 root는 호스트의 root다.

루트 교체에서 떼어 낸 루트도 다시 마운트할 수 있으면 되살아난다. `--privileged` 컨테이너는 호스트의 디스크 장치가 보이고 mount도 부를 수 있어서 호스트 파일 시스템을 다시 붙일 수 있다.

### Copy-up Cost

레이어를 고치지 않으므로 쓰기에 비용이 든다. OverlayFS는 블록이 아니라 파일 단위로 동작한다. 2GB 파일의 한 바이트를 고쳐도 처음 한 번은 2GB를 통째로 upperdir에 복사한 뒤에 쓴다. 두 번째 쓰기부터는 upperdir 파일에 바로 쓴다.

4KB 설정 파일과 2GB DB 파일을 한 줄씩 고친다. 두 경우에 쓰기가 시작되기까지 걸리는 시간을 비교한다.

<figure class="fig" data-figure="container-cow" data-scene="1">
  <figcaption>설정 파일 4KB: 복사가 바로 끝난다</figcaption>
</figure>

4KB 파일은 복사가 1ms 안에 끝나 copy-up이 없을 때와 차이가 없다.

<figure class="fig" data-figure="container-cow" data-scene="2">
  <figcaption>DB 파일 2GB: 복사하는 2초 동안 기다린다</figcaption>
</figure>

2GB 파일은 디스크가 초당 약 1GB를 쓴다고 보면 2초쯤 복사하는 동안 첫 쓰기가 기다리고 디스크도 2GB를 더 차지한다. 고친 양은 한 줄로 같아도 복사할 양이 파일 크기를 따라가서 대기가 생긴다.

단 블록 공유(reflink)를 지원하는 XFS나 Btrfs에서는 커널이 복사 대신 블록을 공유해서 곧바로 끝난다.

### upperdir Lifetime

upperdir는 컨테이너와 함께 생기고 `docker rm`과 함께 지워진다. 그래서 새 버전으로 바꾸면 그 안에 쓴 파일이 사라진다.

## Alternatives

### Volume

**볼륨(volume)**: 호스트의 디렉터리나 디스크를 컨테이너 경로에 직접 마운트한 것.

같은 틀에서 앱이 upperdir에 쓸 때와 볼륨 경로에 쓸 때를 비교한다.

<figure class="fig" data-figure="container-volume" data-scene="1">
  <figcaption>upperdir에 쓰기: docker rm과 함께 지워진다</figcaption>
</figure>

기본 경로에 쓴 파일은 merged와 OverlayFS를 지나 upperdir에 쌓인다. 이미지 안의 파일이면 copy-up을 거치고 컨테이너와 수명이 같다.

<figure class="fig" data-figure="container-volume" data-scene="2">
  <figcaption>볼륨에 쓰기: docker rm 뒤에도 남는다</figcaption>
</figure>

볼륨은 OverlayFS를 거치지 않으니 copy-up이 없고 컨테이너를 지워도 남는다. 한계의 copy-up 비용과 upperdir 수명이 함께 빠진다.

```bash
docker run -v pgdata:/var/lib/postgresql/data postgres:17   # 이름 있는 볼륨
```

쿠버네티스에서는 파드와 함께 사라져도 되는 임시 파일은 `emptyDir`로, 남아야 하는 데이터는 PersistentVolumeClaim(디스크를 요청해 파드에 붙이는 객체)으로 붙인다. `emptyDir`는 파드와 함께 사라지므로 남아야 하는 데이터에는 맞지 않는다. DB, 로그, 업로드처럼 크고 자주 쓰는 파일은 처음부터 볼륨 경로에 둔다.

### --init

앱이 신호를 직접 다루지 않으면 `docker run --init`으로 작은 init(tini)을 PID 1에 두고 앱을 그 자식으로 띄운다. 아래 그림은 같은 틀에서 tini가 PID 1 자리에 들어간 모습이다.

<figure class="fig" data-figure="container-init">
  <figcaption>--init: tini가 PID 1, 앱은 그 자식</figcaption>
</figure>

tini가 SIGTERM을 받아 앱에 넘긴다. 앱은 PID 1이 아니므로 핸들러가 없어도 신호를 받고 바로 끝난다. tini는 부모를 잃은 프로세스도 거둬서 좀비가 쌓이지 않는다.

쿠버네티스에는 `--init` 옵션이 없다. 이미지의 ENTRYPOINT에 tini를 직접 넣는다.

```dockerfile
RUN apt-get update && apt-get install -y tini
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/app/server.js"]
```

### User Namespace

user namespace를 켜면 컨테이너 안의 root가 호스트에서는 권한 없는 UID가 된다. 아래 그림은 컨테이너의 UID 0이 namespace를 지나 바뀌는 모습이다.

<figure class="fig" data-figure="container-userns">
  <figcaption>user namespace: UID 0이 밖에서는 100000</figcaption>
</figure>

컨테이너 안의 root가 호스트에서는 UID 100000 같은 권한 없는 번호라 컨테이너를 빠져나와도 호스트 파일을 고치지 못한다.

쿠버네티스는 파드 스펙에서 켠다. 노드에 Linux 6.3 이상과 containerd 2.0 또는 CRI-O 1.25 이상이 필요하다.

```yaml
spec:
  hostUsers: false   # 이 파드에 user namespace를 만든다
```

Docker는 데몬 설정 `/etc/docker/daemon.json`의 `"userns-remap": "default"`로 켠다. 이 설정은 그 데몬의 모든 컨테이너에 걸린다.

### Lightweight VM

남이 올린 코드를 돌리는 곳은 앱과 호스트 커널 사이에 커널을 하나 더 둔다.

- Kata Containers: 컨테이너마다 경량 VM을 띄워 게스트 커널을 따로 둔다.
- gVisor: VM이 아니다. 사용자 공간에서 도는 커널(Sentry)이 앱의 시스템 콜을 대신 받는다.

아래 그림은 같은 틀에서 컨테이너 자리에 Kata의 경량 VM이 들어간 모습이다.

<figure class="fig" data-figure="container-vm">
  <figcaption>경량 VM: 게스트 커널이 먼저 받는다</figcaption>
</figure>

앱과 서버의 커널 사이에 게스트 커널이 하나 더 들어가서 커널 취약점이 서버의 커널에 바로 닿지 않는다. 대신 VM처럼 컨테이너마다 커널 메모리가 들고 I/O가 커널을 한 번 더 거친다.

쿠버네티스에서는 노드에 런타임을 설치하고 RuntimeClass를 만든 뒤 파드에 그 이름을 적는다.

```yaml
spec:
  runtimeClassName: kata   # 노드에 설치한 Kata 런타임을 가리키는 RuntimeClass
```

## Summary

자기 이미지만 돌리는 서버라면 기본 구조에 크고 자주 쓰는 파일은 볼륨으로 두고 신호를 다루지 않는 앱은 tini를 PID 1로 두는 편이 안정적일 것으로 보인다. 남이 올린 코드를 돌리는 곳이라면 `hostUsers: false`로 user namespace를 켜거나 RuntimeClass로 Kata나 gVisor를 붙이는 편이 낫지 않을까 싶다.

## References

- [namespaces(7)](https://man7.org/linux/man-pages/man7/namespaces.7.html)
- [pid_namespaces(7)](https://man7.org/linux/man-pages/man7/pid_namespaces.7.html)
- [user_namespaces(7)](https://man7.org/linux/man-pages/man7/user_namespaces.7.html)
- [chroot(2)](https://man7.org/linux/man-pages/man2/chroot.2.html)
- [pivot_root(2)](https://man7.org/linux/man-pages/man2/pivot_root.2.html)
- [runc — libcontainer/rootfs_linux.go](https://github.com/opencontainers/runc/blob/main/libcontainer/rootfs_linux.go)
- [runc — libcontainer/process_linux.go (Apply 뒤 Set)](https://github.com/opencontainers/runc/blob/main/libcontainer/process_linux.go)
- [Linux kernel — Control Group v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)
- [Linux kernel — Overlay Filesystem](https://docs.kernel.org/filesystems/overlayfs.html)
- [Linux kernel — fs/overlayfs/copy_up.c (vfs_clone_file_range)](https://github.com/torvalds/linux/blob/master/fs/overlayfs/copy_up.c)
- [OCI Image Spec — Image Layer Filesystem Changeset](https://github.com/opencontainers/image-spec/blob/main/layer.md)
- [Docker — OverlayFS storage driver](https://docs.docker.com/engine/storage/drivers/overlayfs-driver/)
- [Docker — Volumes](https://docs.docker.com/engine/storage/volumes/)
- [Docker — Build cache](https://docs.docker.com/build/cache/)
- [Docker — docker container stop](https://docs.docker.com/reference/cli/docker/container/stop/)
- [Docker — docker container run (--init)](https://docs.docker.com/reference/cli/docker/container/run/#init)
- [Kubernetes — Pods](https://kubernetes.io/docs/concepts/workloads/pods/)
- [Kubernetes — User Namespaces](https://kubernetes.io/docs/concepts/workloads/pods/user-namespaces/)
- [Kubernetes — Runtime Class](https://kubernetes.io/docs/concepts/containers/runtime-class/)
- [Docker — Isolate containers with a user namespace](https://docs.docker.com/engine/security/userns-remap/)
- [tini](https://github.com/krallin/tini)
- [gVisor — What is gVisor?](https://gvisor.dev/docs/)
- [Kata Containers](https://katacontainers.io/)
- 원글: [Container System(cgroup namespaces)](https://kimjanghyun1010.tistory.com/64), [Container System(filesystem)](https://kimjanghyun1010.tistory.com/90)
