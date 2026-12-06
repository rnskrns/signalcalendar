const dedicated = {'다룽':['96','룽이봤'], '최또':['98','또이봤'], '카나시':['103','카이봤']};
const boardHeadings = {
    '24': ['시그널', '시이봤'],
    '70': ['요리', '외식'],
    '96': ['반응', '정보', '민물', '시그널', '타스', '리캡'],
    '98': ['반응', '정보', '똥글', '시그널', '타스', '리캡', '챗GPT', '와우'],
    '103': ['반응', '정보', '닭발', '시그널', '타스', '리캡', '영화', '뉴나시 레퍼런스']
};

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
    cards.nextElementSibling.remove();
    const controls = board.parentElement;
    controls.style.flexWrap = 'wrap';
    const all = document.createElement('button');
    const reset = document.createElement('button');
    for (const [button, label] of [[all, '전체 확인'], [reset, '초기화']]) {
        button.type = 'button';
        button.className = 'signal-cafe-action';
        button.textContent = label;
        controls.append(button);
    }
    for (const [id, name] of [dedicated[member], ['24','시그널 핫클립'], ['70','꺼억'], ['44','AI그림']]) board.add(new Option(name,id));
    cards.className = 'signal-cafe-grid';
    let posts = [], generation = 0, loading = false, confirmed = new Set();
    const storageKey = () => `signal-cafe-confirmed:${member}:${board.value}`;
    function readConfirmed() {
        try {
            const value = JSON.parse(localStorage.getItem(storageKey()) || '[]');
            return new Set(Array.isArray(value) ? value : []);
        } catch {
            return new Set();
        }
    }
    function saveConfirmed(next) {
        try {
            localStorage.setItem(storageKey(), JSON.stringify([...next]));
        } catch {
            status.textContent = '이 브라우저에 확인 기록을 저장할 수 없어요.';
            return;
        }
        confirmed = next;
        paint();
        if (!loading) status.textContent = cards.childElementCount ? '' : '표시할 미반응 글이 없어요.';
    }
    const visiblePosts = () => posts.filter(post =>
        /^\d+$/.test(post.id) && !confirmed.has(post.id) && (!heading.value || post.heading === heading.value));
    function updateHeadings(selected = heading.value) {
        const values = new Set(board.value === '44' ? ['시그널', member] :
            [...(boardHeadings[board.value] || []), ...posts.map(post => post.heading).filter(Boolean)]);
        heading.replaceChildren(new Option('전체 말머리', ''),
            ...[...values].map(value => new Option(value, value)));
        heading.value = values.has(selected) ? selected : '';
    }
    function paint() {
        cards.replaceChildren();
        const visible = visiblePosts();
        all.disabled = !visible.length;
        reset.disabled = !confirmed.size;
        for (const post of visible) {
            const item = document.createElement('article');
            item.className = 'signal-cafe-item';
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
            const mark = document.createElement('button');
            mark.type = 'button';
            mark.className = 'signal-cafe-action signal-cafe-confirm';
            mark.textContent = '확인';
            mark.setAttribute('aria-label', post.title + ' 확인');
            mark.onclick = () => saveConfirmed(new Set([...confirmed, post.id]));
            item.append(card, mark);
            cards.append(item);
        }
    }
    async function load() {
        const token = ++generation;
        const selectedBoard = board.value;
        posts = [];
        confirmed = readConfirmed();
        updateHeadings('');
        loading = true;
        paint();
        status.textContent = '미반응 글을 불러오는 중…';
        try {
            for (let page = 1; page <= 5; page++) {
            const result = await request(member, selectedBoard, page);
            if (token !== generation || !section.isConnected) return;
            if (!Array.isArray(result?.posts)) throw new Error(result?.error || '카페 응답을 읽을 수 없어요.');
            for (const post of result.posts) {
                if (selectedBoard === '44' && !['시그널', member].includes(post.heading)) continue;
                if (!posts.some(item => item.id === post.id)) posts.push(post);
            }
            updateHeadings();
            paint();
            if (!result.hasMore) break;
            }
            loading = false;
            status.textContent = cards.childElementCount ? '' : '표시할 미반응 글이 없어요.';
        } catch (error) {
            if (token === generation) {
                loading = false;
                status.textContent = error.message;
            }
        }
    }
    board.onchange = load;
    heading.onchange = () => {
        paint();
        if (!loading) status.textContent = cards.childElementCount ? '' : '표시할 미반응 글이 없어요.';
    };
    all.onclick = () => saveConfirmed(new Set([...confirmed, ...visiblePosts().map(post => post.id)]));
    reset.onclick = () => saveConfirmed(new Set());
    load();
}
