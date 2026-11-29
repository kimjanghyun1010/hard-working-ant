---
title: 컨테이너 이해하기
description: 런타임이 namespace를 만들고, cgroup에 넣고, 루트를 이미지 레이어로 바꿔 프로세스 하나를 컨테이너로 만드는 순서를 따라간다.
date: 2026-10-27 12:00:00 +0900
series: Back to the Basic
tags: [container, docker, linux, namespace, cgroup, overlayfs]
scripts: [figures/container.js]
---

## 요약

- 컨테이너는 서버에서 도는 프로그램 하나다. 다른 컨테이너와 서버의 커널(하드웨어를 나눠 주는 운영체제의 중심부) 하나를 같이 쓴다. 그래서 VM보다 가볍지만, 커널 취약점 하나가 모든 컨테이너에 닿는다.
- 컨테이너마다 서버의 다른 프로그램과 네트워크가 보이지 않게 가린다(namespace). 이 가림은 보이는 범위만 나눈다. CPU와 메모리를 쓰는 양은 다른 커널 기능이 따로 막는다.
- 컨테이너에서 처음 뜬 프로그램이 끝나면 컨테이너 전체가 끝난다. 이 프로그램은 종료 신호를 받는 코드를 직접 넣지 않으면 그 신호를 무시한다.
- 컨테이너는 이미지에 든 파일을 자기 최상위 폴더(/)로 삼는다. 최상위 폴더를 바꾼 뒤 서버의 원래 최상위 폴더를 떼어 내서(pivot_root), 컨테이너 안에서 서버 파일로 가는 길이 남지 않는다.
- 이미지는 읽기 전용 파일 묶음(레이어)을 여러 장 쌓은 것이라, 컨테이너 백 개가 레이어 한 벌을 같이 읽는다. 컨테이너가 이미지 속 파일을 고치면 그 파일 전체를 컨테이너 몫의 빈 층으로 복사한다. 이 층은 컨테이너와 함께 지워지므로, 크고 자주 쓰는 데이터는 컨테이너 밖 저장 공간에 둔다.

## 전체 구조

프로세스는 실행 중인 프로그램 하나다. 커널은 하드웨어를 나눠 주는 운영체제의 중심부다. VM은 VM마다 커널을 따로 부팅하고, 컨테이너는 서버의 커널 하나를 같이 쓰는 프로세스다.

컨테이너 런타임은 커널 기능 몇 가지를 차례로 불러, 서버의 프로세스 하나가 자기만의 서버처럼 돌게 만든다.

- **컨테이너 런타임**: runc처럼 커널 기능을 불러 컨테이너 프로세스를 띄우는 프로그램.
- **namespace**: 커널 기능. 프로세스 번호, 네트워크, 호스트 이름 같은 커널 자원을 따로 보이게 한다.
- **cgroup**: 커널 기능. 프로세스 묶음이 쓰는 CPU, 메모리, 프로세스 수를 재고 막는다.
- **컨테이너 프로세스**: 런타임이 띄운 프로세스. 런타임이 pivot_root로 이 프로세스의 최상위 폴더(/)를 이미지의 파일로 바꿔 둔다.
- **OverlayFS**: 커널 기능. 이미지 레이어들과 쓰기 층을 겹쳐 하나의 /로 보여 준다.
- **이미지 레이어**: 파일 변경분을 묶은 읽기 전용 묶음. 여러 컨테이너가 같이 읽는다.
- **쓰기 층**: 컨테이너마다 하나씩 얹는 빈 층. 고친 파일이 여기에 쌓이고 컨테이너와 함께 지워진다. 남길 데이터는 OverlayFS 밖의 볼륨에 쓴다.

```flow
컨테이너 런타임 → namespace, cgroup → 컨테이너 프로세스 → OverlayFS → 이미지 레이어, 쓰기 층
```

화살표는 런타임이 컨테이너 하나를 세울 때 거치는 차례다. 프로세스를 가두는 울타리를 먼저 치고, 그 프로세스가 볼 파일을 겹쳐 채운다.

1. namespace: 커널 자원을 따로 보이게 한다.
2. cgroup: 쓰는 양을 막는다.
3. 루트 파일 시스템 교체: /를 이미지의 파일로 바꾼다.
4. 이미지 레이어와 OverlayFS: 새 루트에 깔 파일을 겹쳐 만든다.
5. copy-up과 볼륨: 컨테이너가 파일을 쓸 때 치르는 값

## namespace

VM은 격리를 커널을 따로 둬서 푼다. 하이퍼바이저(hypervisor)가 CPU, 메모리, 디스크를 VM 여러 대에 나눠 주고, VM마다 게스트 커널을 따로 부팅한다. 컨테이너는 커널을 하나만 둬서, 아래 그림처럼 파일 읽기 한 번이 게스트 커널과 하이퍼바이저 없이 호스트 커널로 바로 간다.

<figure class="fig" data-figure="container-stack">
  <figcaption>파일 읽기 요청이 디스크까지 가는 길</figcaption>
</figure>

계산하는 명령은 CPU의 가상화 기능 덕분에 VM 안에서도 CPU에서 바로 돈다. 차이는 I/O(디스크와 네트워크 입출력) 경로, VM마다 드는 커널 메모리, 뜨는 시간에서 난다. VM은 OS를 부팅하고 컨테이너는 프로세스 하나를 띄운다. 대신 격리의 벽이 얇다. 커널 취약점 하나가 그 서버의 모든 컨테이너에 닿는다. 그래서 남이 올린 코드를 돌리는 곳은 컨테이너마다 경량 VM을 씌우는 Kata Containers나 gVisor를 쓴다.

컨테이너 안에서 `ps`를 치면 호스트의 프로세스 수백 개 대신 자기 프로세스 몇 개만 보인다. namespace는 커널 자원 하나를 프로세스 묶음마다 따로 보이게 한다. 리눅스에는 마운트 목록(mnt), 호스트 이름(uts), 프로세스 번호(pid), 네트워크(net), UID(user) 등 8가지가 있다.

런타임은 새 프로세스를 만드는 시스템 콜 `clone(2)`에 `CLONE_NEWPID`, `CLONE_NEWNET` 같은 플래그를 붙여 새 namespace 안에 프로세스를 낳는다. 이미 있는 namespace에는 `setns(2)`로 들어간다. 아래 그림처럼 같은 프로세스, 같은 패킷, 같은 사용자가 호스트와 컨테이너 안에서 다른 번호와 장치로 보인다.

<figure class="fig" data-figure="container-ns">
  <figcaption>호스트와 컨테이너가 같은 것을 다르게 보는 모습</figcaption>
</figure>

```bash
lsns                           # 호스트의 namespace 목록과 첫 프로세스
nsenter -t 4321 -n ip addr     # 4321의 network namespace에서 호스트의 ip 명령 실행
```

PID namespace의 첫 프로세스는 그 안에서 PID 1이 되고 init의 규칙을 떠안는다.

- 바깥에서 보낸 신호는 PID 1이 핸들러(그 신호를 받으면 실행할 함수)를 등록한 것만 닿는다. 핸들러 없는 앱은 `docker stop`의 SIGTERM을 무시하고, 기본 10초 뒤 SIGKILL로 끝난다.
- 부모를 잃은 프로세스는 PID 1의 자식이 되므로, PID 1이 이들을 거둬야 좀비(끝났는데 아무도 거두지 않아 프로세스 표에 남은 항목)가 쌓이지 않는다.
- PID 1이 끝나면 커널이 namespace 안의 나머지 프로세스를 모두 끝낸다. 컨테이너의 수명이 첫 프로세스의 수명과 같은 이유다.

앱이 신호를 직접 다루지 않으면 `docker run --init`으로 작은 init(tini)을 PID 1에 두고 앱을 그 자식으로 띄운다.

user namespace는 안의 root(UID 0)를 호스트의 권한 없는 UID로 옮겨 적는다. Docker와 쿠버네티스는 이 namespace를 기본으로 만들지 않아서, 따로 켜지 않으면 컨테이너의 root는 호스트의 root다.

namespace는 나눠 갖기도 한다. 쿠버네티스 파드 안 컨테이너는 network namespace를 같이 써서, 사이드카(sidecar) 컨테이너가 앱에 `localhost:8080`으로 붙는다.

## cgroup

namespace는 보이는 것만 나누고 양은 나누지 않는다. 한 컨테이너가 메모리를 다 쓰면 옆 컨테이너도 같이 모자란다. cgroup(control group)은 프로세스 묶음이 쓰는 CPU, 메모리, I/O, 프로세스 수를 재고 막는다.

커널은 cgroup을 `/sys/fs/cgroup` 아래 디렉터리로 보여 준다. 디렉터리 하나가 cgroup 하나이고, 그 안의 파일에 값을 쓰면 제한이 걸린다.

```bash
mkdir /sys/fs/cgroup/demo
echo 512M > /sys/fs/cgroup/demo/memory.max            # 메모리 상한
echo "30000 100000" > /sys/fs/cgroup/demo/cpu.max     # 100ms마다 30ms
echo 100 > /sys/fs/cgroup/demo/pids.max               # 프로세스 100개까지
echo $$ > /sys/fs/cgroup/demo/cgroup.procs            # 지금 셸을 넣는다
```

이후 fork(프로세스가 자기를 복제해 자식을 만드는 호출)한 자식은 부모의 cgroup에서 태어난다. 그래서 런타임이 첫 프로세스 하나만 넣어도 컨테이너 안에서 생기는 프로세스가 모두 같은 상한을 받는다.

쿠버네티스의 limit도 이 파일에 적힌다. 파드 cgroup은 kubelet이 만들고, 컨테이너 cgroup은 containerd가 부른 runc가 만든다. 아래 그림처럼 runc는 PID를 먼저 넣고 상한을 쓴 뒤에 앱을 시작한다. PID를 넣은 때부터 커널이 그 프로세스의 사용량을 그 cgroup에 합산한다.

<figure class="fig" data-figure="container-cgroup">
  <figcaption>kubelet과 런타임이 컨테이너 하나에 cgroup을 만드는 순서</figcaption>
</figure>

노드에는 `kubepods.slice` 아래 파드 cgroup, 그 아래 컨테이너 cgroup이 생긴다. 부모의 상한은 자식 전체에 걸려서, 파드 cgroup의 상한이 컨테이너들의 합을 한 번 더 막는다. `pids.max`는 자기를 끝없이 복제하는 fork 폭탄이 노드의 PID를 바닥내는 것을 막는다. CPU 상한의 쓰로틀링은 [CPU 이해하기]({{ site.baseurl }}{% post_url 2026-10-25-k8s-cpu-request-limit %}), 메모리 상한의 OOM은 [메모리 이해하기]({{ site.baseurl }}{% post_url 2026-10-26-memory %})에 정리했다.

## 루트 파일 시스템 교체

cgroup에 들어간 프로세스도 아직 호스트의 /를 본다. 런타임은 마지막으로 프로세스의 루트를 이미지의 파일로 바꾼다.

가장 단순한 `chroot(2)`는 `/`로 시작하는 경로를 풀 때의 출발점 하나만 바꾼다. 매뉴얼은 보안 목적으로 쓰지 말라고 경고한다. chroot가 현재 디렉터리(cwd)를 바꾸지 않아서, 안쪽 디렉터리로 chroot를 한 번 더 하면 지금 있는 디렉터리가 새 루트 바깥에 남는다. 거기서 `..`를 따라 올라가면 진짜 /에 닿는다.

```c
mkdir(".out", 0755);
chroot(".out");              // 루트만 안쪽으로 옮기고 cwd는 바깥에 둔다
chdir("../../../../..");     // 새 루트를 지나치지 않으니 진짜 /까지 오른다
chroot(".");
execl("/bin/sh", "sh", NULL);
```

`pivot_root(2)`는 경로의 출발점이 아니라 mount namespace의 루트 마운트 자체를 바꾼다. 새 루트를 /로 올리고 옛 루트를 그 아래로 내린 뒤 떼어 내면, 위로 올라갈 마운트가 남지 않는다. runc도 `pivot_root`로 옮긴 뒤 옛 루트를 떼어 낸다.

<figure class="fig" data-figure="container-root">
  <figcaption>chroot와 pivot_root에서 위로 올라가는 길</figcaption>
</figure>

떼어 낸 루트도 다시 마운트할 수 있으면 되살아난다. `--privileged` 컨테이너는 호스트의 디스크 장치가 보이고 mount도 부를 수 있어서 호스트 파일 시스템을 다시 붙일 수 있다.

## 이미지 레이어와 OverlayFS

새 루트에는 OS 파일과 앱이 깔려 있어야 한다. 이 파일을 컨테이너마다 통째로 복사하면 백 개에 백 벌이 들므로, 이미지는 변경분(레이어)을 쌓은 묶음으로 두고 컨테이너는 그 위에 얇은 쓰기 층 하나만 얹는다.

레이어는 파일 시스템 변경분을 하나로 묶은 tar 파일이다. 지운 파일은 이름 앞에 `.wh.`를 붙인 빈 파일(화이트아웃, whiteout)로 적는다. Dockerfile에서는 `RUN`, `COPY`, `ADD`가 레이어를 하나씩 만들고, 아래 그림처럼 베이스가 같은 이미지 둘은 베이스 레이어를 디스크에 한 벌만 둔다.

```dockerfile
FROM node:22-slim
COPY package*.json /app/
RUN cd /app && npm ci
COPY . /app/
CMD node /app/server.js
```

<figure class="fig" data-figure="container-layers">
  <figcaption>Dockerfile 명령마다 쌓이는 레이어 (크기는 예시)</figcaption>
</figure>

빌드 캐시도 레이어 단위다. 어떤 명령의 입력이 바뀌면 그 레이어와 위의 레이어를 전부 다시 만들어서, 위처럼 `package.json`을 먼저 복사해 `npm ci`를 돌리면 소스만 고쳤을 때 의존성 설치를 건너뛴다.

레이어를 겹쳐 하나의 /로 보여 주는 일은 커널의 OverlayFS가 한다.

- lowerdir: 이미지 레이어들. 읽기 전용이다.
- upperdir: 컨테이너마다 하나씩 생기는 쓰기 층.
- merged: 겹쳐 보이는 결과. 컨테이너의 /가 여기다.

같은 이름이 여러 층에 있으면 위층 것이 보인다. 읽을 때는 위층부터 찾아 내려가고, 고치면 파일을 위층으로 복사(copy-up)한 뒤 바꾸고, 지우면 위층에 화이트아웃을 만든다.

<figure class="fig" data-figure="container-overlay">
  <figcaption>읽기, 고치기, 지우기에서 OverlayFS 세 층</figcaption>
</figure>

lowerdir는 고치거나 지울 때도 바뀌지 않아서 컨테이너 백 개가 레이어 한 벌을 같이 읽는다. 같은 이유로 앞 레이어에서 받은 파일을 다음 `RUN`에서 지우면 화이트아웃만 하나 더 쌓여 이미지가 줄지 않는다. 받은 파일은 같은 `RUN` 안에서 지운다.

## copy-up과 볼륨

레이어를 고치지 않는 대가는 쓰기에서 치른다. OverlayFS는 블록이 아니라 파일 단위로 동작해서, 2GB 파일의 한 바이트를 고쳐도 처음 한 번은 2GB를 통째로 upperdir에 복사한 뒤에 쓴다. 두 번째 쓰기부터는 위층 파일에 바로 쓴다.

아래 그림은 4KB 설정 파일과 2GB DB 파일을 한 줄 고치는 모습을 차례로 보여 준다. 쓰기가 시작되기까지 걸리는 시간을 비교한다.

<figure class="fig" data-figure="container-cow">
  <figcaption>이미지 안의 파일을 처음 고칠 때 (복사 시간은 디스크 1GB/s를 가정한 대략값)</figcaption>
</figure>

4KB 파일은 복사가 1ms 안에 끝나 차이가 없다. 2GB 파일은 디스크가 초당 약 1GB를 쓴다고 보면 2초쯤 복사하는 동안 첫 쓰기가 기다리고, 디스크도 2GB를 더 차지한다. 단 블록 공유(reflink)를 지원하는 XFS나 Btrfs에서는 커널이 복사 대신 블록을 공유해서 곧바로 끝난다.

upperdir는 수명에도 한계가 있다. 컨테이너와 함께 생기고 `docker rm`과 함께 지워지므로, 새 버전으로 바꾸면 그 안에 쓴 파일이 사라진다.

볼륨(volume)은 호스트의 디렉터리나 디스크를 컨테이너 경로에 직접 마운트한 것이다. OverlayFS를 거치지 않으니 copy-up이 없고, 컨테이너를 지워도 남는다.

```bash
docker run -v pgdata:/var/lib/postgresql/data postgres:17   # 이름 있는 볼륨
docker diff <컨테이너>    # upperdir의 변경 목록 (A 추가, C 변경, D 삭제)
```

쿠버네티스에서는 파드와 함께 사라져도 되는 임시 파일은 `emptyDir`로, 남아야 하는 데이터는 PersistentVolumeClaim(디스크를 요청해 파드에 붙이는 객체)으로 붙인다. DB, 로그, 업로드처럼 크고 자주 쓰는 파일은 처음부터 볼륨 경로에 둔다.

## 참고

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
- [Kubernetes — Pods](https://kubernetes.io/docs/concepts/workloads/pods/)
- 원글: [Container System(cgroup namespaces)](https://kimjanghyun1010.tistory.com/64), [Container System(filesystem)](https://kimjanghyun1010.tistory.com/90)
