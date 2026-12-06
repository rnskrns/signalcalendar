const dedicated = {'다룽':['96','룽이봤'], '최또':['98','또이봤'], '카나시':['103','카이봤']};

function request(member, board, page) {
    return new Promise((resolve, reject) => {
        const requestId = crypto.randomUUID();
        const timer = setTimeout(() => {
            window.removeEventListener('message', receive);
            reject(new Error('Signal 확장 프로그램 연결 또는 네이버 로그인을 확인해 주세요.'));
        }, 120000);
        function receive(event) {
            if (event.source !== window || event.origin !== location.origin ||
                event.data?.type !== 'SIGNAL_CAFE_FEED_RESPONSE' || event.data.requestId !== requestId) return;
            clearTimeout(timer);
            window.removeEventListener('message', receive);
            resolve(event.data.result);
        }
        window.addEventListener('message', receive);
        window.postMessage({type:'SIGNAL_CAFE_FEED_REQUEST', requestId, member, board, page}, location.origin);
    });
}

export function renderCafeFeed(container, member, navigation) {
    if (container.querySelector('.signal-cafe-feed')?.dataset.member === member) return;
    container.className = 'signal-centered-content signal-utility-content w-full mx-auto pb-6';
    container.innerHTML = navigation + '<section class="signal-cafe-feed p-5"><h2 class="text-2xl font-bold"></h2><div class="flex gap-3 my-4"><select aria-label="게시판"></select><select aria-label="말머리"></select></div><p role="status"></p><div class="grid gap-3"></div><button type="button" class="mt-4 border rounded-lg p-2" hidden>더 보기</button></section>';
    const section = container.querySelector('.signal-cafe-feed');
    section.dataset.member = member;
    section.querySelector('h2').textContent = member + ' 미반응 카페 글';
    const [board, heading] = section.querySelectorAll('select');
    const status = section.querySelector('[role=status]');
    const cards = status.nextElementSibling;
    const more = cards.nextElementSibling;
    for (const [id, name] of [dedicated[member], ['24','시그널 핫클립'], ['70','꺼억'], ['44','AI그림']]) board.add(new Option(name,id));
    cards.className = 'signal-cafe-grid';
    let posts = [], page = 0, generation = 0;
    function paint() {
        cards.replaceChildren();
        for (const post of posts) {
            if ((heading.value && post.heading !== heading.value) || !/^\d+$/.test(post.id)) continue;
            const card = document.createElement('a');
            card.className = 'signal-cafe-card';
            card.href = 'https://cafe.naver.com/ca-fe/cafes/30973382/articles/' + post.id;
            card.target = '_blank';
            card.rel = 'noopener noreferrer';
            const thumb = document.createElement('div');
            thumb.className = 'signal-cafe-thumb';
            thumb.textContent = '미리보기 없음';
            if (/^https:\/\/[^/]*\.pstatic\.net\//i.test(post.thumbnail)) {
                const img = document.createElement('img');
                img.alt = '';
                img.loading = 'lazy';
                img.src = post.thumbnail;
                img.onerror = () => { thumb.textContent = '미리보기 없음'; };
                thumb.replaceChildren(img);
            }
            const body = document.createElement('div');
            body.className = 'signal-cafe-card-body';
            const time = typeof post.time === 'number' ? new Date(post.time).toLocaleString('ko-KR', {timeZone:'Asia/Seoul'}) : post.time;
            for (const [tag, value] of [
                ['div', [board.selectedOptions[0].text, post.heading].filter(Boolean).join(' · ')],
                ['strong', post.title],
                ['div', [post.writer, time, '조회 ' + (post.views ?? '—'), '좋아요 ' + post.likes, '댓글 ' + post.comments].filter(Boolean).join(' · ')]
            ]) {
                const line = document.createElement(tag);
                line.textContent = value;
                body.append(line);
            }
            card.append(thumb, body);
            cards.append(card);
        }
    }
    async function load(reset) {
        const token = ++generation;
        if (reset) {
            posts = [];
            page = 0;
            heading.replaceChildren(new Option('전체 말머리',''));
            cards.replaceChildren();
        }
        more.hidden = true;
        status.textContent = '미반응 글을 불러오는 중…';
        try {
            const result = await request(member, board.value, page + 1);
            if (token !== generation || !section.isConnected) return;
            if (!Array.isArray(result?.posts)) throw new Error(result?.error || '카페 응답을 읽을 수 없어요.');
            page++;
            for (const post of result.posts) if (!posts.some(item => item.id === post.id)) posts.push(post);
            const selected = heading.value;
            heading.replaceChildren(new Option('전체 말머리',''),
                ...[...new Set(posts.map(post => post.heading).filter(Boolean))].map(value => new Option(value,value)));
            heading.value = selected;
            paint();
            status.textContent = posts.length ? '' : '이 페이지에는 표시할 미반응 글이 없어요.';
            more.hidden = !result.hasMore;
        } catch (error) {
            if (token === generation) status.textContent = error.message;
        }
    }
    board.onchange = () => load(true);
    heading.onchange = paint;
    more.onclick = () => load(false);
    load(true);
}
