const dedicated = {'다룽':['96','룽이봤'], '최또':['98','또이봤'], '카나시':['103','카이봤']};
const boardHeadings = {
    '24': ['시그널', '시이봤'],
    '70': ['요리', '외식'],
    '96': ['반응', '정보', '민물', '시그널', '타스', '리캡'],
    '98': ['반응', '정보', '똥글', '시그널', '타스', '리캡', '챗GPT', '와우'],
    '103': ['반응', '정보', '닭발', '시그널', '타스', '리캡', '영화', '뉴나시 레퍼런스']
};

function request(member, board, page, onConnectionDelay) {
    return new Promise((resolve, reject) => {
        const requestId = crypto.randomUUID();
        function stopWaiting() {
            clearTimeout(connectionTimer);
            clearTimeout(responseTimer);
            window.removeEventListener('message', receive);
        }
        let acknowledged = false;
        const connectionTimer = setTimeout(onConnectionDelay, 5000);
        const responseTimer = setTimeout(() => {
            stopWaiting();
            const error = new Error('카페 조회 응답이 지연되고 있어요. 다시 시도해 주세요.');
            if (!acknowledged) error.code = 'SIGNAL_EXTENSION_UNAVAILABLE';
            reject(error);
        }, 120000);
        function receive(event) {
            if (event.source !== window || event.origin !== location.origin ||
                event.data?.requestId !== requestId) return;
            if (event.data.type === 'SIGNAL_CAFE_FEED_ACK') {
                acknowledged = true;
                clearTimeout(connectionTimer);
                return;
            }
            if (event.data.type !== 'SIGNAL_CAFE_FEED_RESPONSE') return;
            stopWaiting();
            resolve(event.data.result);
        }
        window.addEventListener('message', receive);
        window.postMessage({type:'SIGNAL_CAFE_FEED_REQUEST', requestId, member, board, page}, location.origin);
    });
}

let refreshOpenedPosts;
window.addEventListener('focus', () => refreshOpenedPosts?.());
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshOpenedPosts?.();
});

export function renderCafeFeed(container, member, navigation, canConfirm) {
    if (container.querySelector('.signal-cafe-feed')?.dataset.member === member) return;
    container.className = 'signal-centered-content signal-cafe-page w-full mx-auto pb-6';
    container.innerHTML = navigation + '<section class="signal-cafe-feed p-5"><header class="signal-cafe-header"><div class="flex flex-wrap items-center gap-3"><h2 class="text-2xl font-bold">놓친 글 모아보기</h2><a class="signal-cafe-action" href="https://naver.me/xuFjYjiE" target="_blank" rel="noopener noreferrer">설명</a></div><input class="signal-cafe-search" type="search" aria-label="제목 또는 닉네임 검색" placeholder="제목 또는 닉네임 검색"></header><div class="signal-cafe-boards" role="group" aria-label="게시판"></div><div class="flex gap-3 my-4"><select aria-label="말머리"></select><output class="signal-cafe-count" aria-live="polite"></output></div><p role="status"></p><div class="grid gap-3"></div><button type="button" class="mt-4 border rounded-lg p-2" hidden>더 보기</button></section>';
    const section = container.querySelector('.signal-cafe-feed');
    section.dataset.member = member;
    const heading = section.querySelector('select');
    const search = section.querySelector('input[type="search"]');
    const count = section.querySelector('output');
    const countValue = document.createElement('strong');
    count.title = '현재 표시 중인 미반응 글 개수';
    count.append('미반응 글 ', countValue);
    const boardGroup = section.querySelector('.signal-cafe-boards');
    const boardNames = new Map([dedicated[member], ['24','시그널 핫클립'], ['70','꺼억'], ['44','AI그림']]);
    let boardId = dedicated[member][0];
    const status = section.querySelector('[role=status]');
    const cards = status.nextElementSibling;
    const more = cards.nextElementSibling;
    more.className = 'signal-cafe-action signal-cafe-more';
    const controls = heading.parentElement;
    controls.style.flexWrap = 'wrap';
    const all = document.createElement('button');
    const reset = document.createElement('button');
    for (const [button, label] of [[all, '전체 확인'], [reset, '초기화']]) {
        button.type = 'button';
        button.className = 'signal-cafe-action signal-cafe-admin';
        button.textContent = label;
        controls.append(button);
    }
    for (const [id, name] of boardNames) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'signal-cafe-action';
        button.dataset.board = id;
        button.textContent = name;
        button.setAttribute('aria-pressed', String(id === boardId));
        button.onclick = () => {
            if (id === boardId) return;
            boardId = id;
            for (const option of boardGroup.children) {
                option.setAttribute('aria-pressed', String(option.dataset.board === id));
            }
            load(true);
        };
        boardGroup.append(button);
    }
    cards.className = 'signal-cafe-grid';
    let posts = [], generation = 0, loading = false, confirmed = new Set();
    let nextPage = 1, hasMore = true;
    const openedPosts = new Map();
    let checkingOpenedPosts = false;
    refreshOpenedPosts = async () => {
        if (!section.isConnected || document.hidden || loading || checkingOpenedPosts || !openedPosts.size) return;
        const board = boardId;
        const token = generation;
        const entries = [...openedPosts];
        openedPosts.clear();
        const removed = new Set();
        const pages = new Map();
        function readPage(page) {
            if (!pages.has(page)) pages.set(page, request(member, board, page));
            return pages.get(page);
        }
        checkingOpenedPosts = true;
        try {
            for (const [id, page] of entries) {
                const current = await readPage(page);
                if (!Array.isArray(current?.posts) || current.posts.some(post => post.id === id)) continue;
                // New or deleted articles can move a post to an adjacent page.
                const neighbors = await Promise.all([
                    ...(page > 1 ? [readPage(page - 1)] : []),
                    ...(current.hasMore ? [readPage(page + 1)] : [])
                ]);
                if (neighbors.every(result => Array.isArray(result?.posts) && !result.posts.some(post => post.id === id))) {
                    removed.add(id);
                }
            }
            if (section.isConnected && generation === token && removed.size) {
                posts = posts.filter(post => !removed.has(post.id));
                applyFilters();
            }
        } catch {
            // Keep the displayed results if rechecking fails.
        } finally {
            checkingOpenedPosts = false;
        }
    };
    const storageKey = () => `signal-cafe-confirmed:${member}:${boardId}`;
    function readConfirmed() {
        try {
            const value = JSON.parse(localStorage.getItem(storageKey()) || '[]');
            return new Set(Array.isArray(value) ? value : []);
        } catch {
            return new Set();
        }
    }
    function saveConfirmed(next) {
        if (!canConfirm()) return;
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
    const searchText = value => String(value ?? '').normalize('NFC').toLocaleLowerCase('ko');
    const visiblePosts = () => {
        const query = searchText(search.value.trim());
        return posts.filter(post =>
            /^\d+$/.test(post.id) && !confirmed.has(post.id) && (!heading.value || post.heading === heading.value) &&
            (!query || searchText(post.title).includes(query) || searchText(post.writer).includes(query)));
    };
    function updateHeadings(selected = heading.value) {
        const values = new Set(boardId === '44' ? ['시그널', member] :
            [...(boardHeadings[boardId] || []), ...posts.map(post => post.heading).filter(Boolean)]);
        heading.replaceChildren(new Option('전체', ''),
            ...[...values].map(value => new Option(value, value)));
        heading.value = values.has(selected) ? selected : '';
    }
    function paint() {
        cards.replaceChildren();
        const visible = visiblePosts();
        countValue.textContent = `${visible.length}개`;
        all.disabled = !visible.length;
        reset.disabled = !confirmed.size;
        for (const post of visible) {
            const item = document.createElement('article');
            item.className = 'signal-cafe-item';
            const card = document.createElement('a');
            card.className = 'signal-cafe-card';
            card.href = 'https://cafe.naver.com/restormy/' + post.id;
            card.target = '_blank';
            card.rel = 'noopener noreferrer';
            function rememberPost() {
                openedPosts.set(post.id, post.sourcePage);
            }
            card.addEventListener('click', rememberPost);
            card.addEventListener('auxclick', event => {
                if (event.button === 1) rememberPost();
            });
            const thumb = document.createElement('div');
            thumb.className = 'signal-cafe-thumb';
            if (/^https:\/\/[^/]*\.pstatic\.net\//i.test(post.thumbnail)) {
                const img = document.createElement('img');
                img.alt = '';
                img.loading = 'lazy';
                img.src = post.thumbnail;
                img.referrerPolicy = 'no-referrer';
                img.onerror = () => thumb.remove();
                thumb.replaceChildren(img);
            }
            const body = document.createElement('div');
            body.className = 'signal-cafe-card-body';
            const time = typeof post.time === 'number' ? new Date(post.time).toLocaleString('ko-KR', {timeZone:'Asia/Seoul'}) : post.time;
            for (const [tag, value] of [
                ['div', [boardNames.get(boardId), post.heading].filter(Boolean).join(' · ')],
                ['strong', post.title],
                ['div', [post.writer, time, '조회 ' + (post.views ?? '—'), '좋아요 ' + post.likes, '댓글 ' + post.comments].filter(Boolean).join(' · ')]
            ]) {
                const line = document.createElement(tag);
                line.textContent = value;
                body.append(line);
            }
            card.append(body);
            if (thumb.childElementCount) card.append(thumb);
            const mark = document.createElement('button');
            mark.type = 'button';
            mark.className = 'signal-cafe-action signal-cafe-confirm signal-cafe-admin';
            mark.textContent = '확인';
            mark.setAttribute('aria-label', post.title + ' 확인');
            mark.onclick = () => saveConfirmed(new Set([...confirmed, post.id]));
            item.append(card, mark);
            cards.append(item);
        }
    }
    async function load(fresh = false) {
        const token = ++generation;
        const selectedBoard = boardId;
        if (fresh) {
            openedPosts.clear();
            posts = [];
            nextPage = 1;
            hasMore = true;
            confirmed = readConfirmed();
            updateHeadings('');
        }
        const existingIds = new Set(posts.map(post => post.id));
        loading = true;
        more.hidden = true;
        paint();
        const loadingMessage = '미반응 글을 불러오는 중…';
        status.textContent = loadingMessage;
        function showInstallLink() {
            if (token !== generation || !section.isConnected) return;
            const notice = document.createElement('span');
            notice.className = 'signal-cafe-install';
            const copy = document.createElement('span');
            copy.className = 'signal-cafe-install-copy';
            const title = document.createElement('strong');
            title.textContent = 'Signal 확장 프로그램 연결이 확인되지 않았어요.';
            const instructions = document.createElement('span');
            instructions.textContent = '설치한 뒤 페이지를 새로고침해 주세요.';
            copy.append(title, instructions);
            const install = document.createElement('a');
            install.href = 'https://chromewebstore.google.com/detail/dblpllkikodcdlmfohdnljegobdbhinl?utm_source=item-share-cb';
            install.target = '_blank';
            install.rel = 'noopener noreferrer';
            install.className = 'signal-cafe-action signal-cafe-install-link';
            install.textContent = 'Signal 확장 프로그램 설치';
            notice.append(copy, install);
            status.replaceChildren(notice);
        }
        try {
            for (let batch = 0; batch < 5 && hasMore; batch++) {
                const result = await request(member, selectedBoard, nextPage, showInstallLink);
                if (token !== generation || !section.isConnected) return;
                if (!Array.isArray(result?.posts)) throw new Error(result?.error || '카페 응답을 읽을 수 없어요.');
                status.textContent = loadingMessage;
                for (const post of result.posts) {
                    if (selectedBoard === '44' && !['시그널', member].includes(post.heading)) continue;
                    if (!posts.some(item => item.id === post.id)) posts.push({ ...post, sourcePage: nextPage });
                }
                updateHeadings();
                paint();
                nextPage++;
                hasMore = Boolean(result.hasMore);
                if (!fresh && visiblePosts().filter(post => !existingIds.has(post.id)).length >= 10) break;
            }
            loading = false;
            more.hidden = !hasMore;
            status.textContent = cards.childElementCount ? '' : '표시할 미반응 글이 없어요.';
            if (document.hasFocus()) refreshOpenedPosts?.();
        } catch (error) {
            if (token === generation && section.isConnected) {
                loading = false;
                more.hidden = false;
                status.textContent = error.message;
                if (error.code === 'SIGNAL_EXTENSION_UNAVAILABLE') showInstallLink();
            }
        }
    }
    function applyFilters() {
        paint();
        if (!loading && !status.querySelector('.signal-cafe-install')) {
            status.textContent = cards.childElementCount ? '' : '현재 조건에 맞는 미반응 글이 없어요.';
        }
    }
    heading.addEventListener('change', applyFilters);
    search.addEventListener('input', applyFilters);
    all.onclick = () => saveConfirmed(new Set([...confirmed, ...visiblePosts().map(post => post.id)]));
    reset.onclick = () => saveConfirmed(new Set());
    more.onclick = () => { if (!loading) load(); };
    load(true);
    if (document.scrollingElement) document.scrollingElement.scrollLeft = 0;
}
