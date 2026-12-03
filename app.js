const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const dec = s => { const t = document.createElement('textarea'); t.innerHTML = s || ''; return t.value; };
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.,!?;:…"“”]/g, '').replace(/\s+/g, ' ').trim();

let screen = 'home', R = [], i = 0, pl = null, ready = false, want = null, playing = null, pending = null;
let dict = false, dictBase = '', dictInterimLen = 0, dictHistory = [];
let mic = false, rec = null, stream = null, ctx = null, an = null, lv = 0, tts = false, retryDelay = 180, speakingPulse = 0;
let list = []; try { list = JSON.parse(localStorage.getItem('lista') || '[]'); } catch {}

const TIPS = {
  home: ['Abrir YouTube', 'Pesquisar no Google', 'Criar lista sobre música', 'Abrir Bloco de Notas'],
  yt: ['Criar lista sobre comida', 'Vídeo 2', 'Tocar minha lista', 'Próximo', 'Adicionar à lista', 'Aumentar volume'],
  notes: ['Iniciar ditado', 'Vírgula', 'Ponto final', 'Nova linha', 'Apagar última palavra', 'Apagar texto', 'Parar ditado']
};

function speak(text) {
  if (!tts || !('speechSynthesis' in window) || !text) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    u.rate = 1.08;
    speechSynthesis.speak(u);
  } catch {}
}

function status(m, kind = '', html = false, say = false) {
  const s = $('#st');
  s.dataset.kind = kind;
  s[html ? 'innerHTML' : 'textContent'] = m;
  if (say && !html) speak(m);
}

function heard(t, interim = false) {
  const h = $('#heard');
  h.textContent = t ? (interim ? 'Ouvindo: ' + t + '…' : '“' + t + '”') : 'Aguardando sua voz…';
  h.style.opacity = interim ? '0.68' : '1';
  if (!interim) {
    h.classList.remove('pop');
    void h.offsetWidth;
    h.classList.add('pop');
  }
}

function tips() {
  const b = $('#tips');
  b.innerHTML = '';
  TIPS[screen].forEach(t => {
    const c = document.createElement('button');
    c.textContent = t;
    c.onclick = () => handle(t);
    b.append(c);
  });
}

function ui() {
  $('#miclabel').textContent = mic ? 'Parar microfone' : 'Ligar microfone';
  $('#mic').classList.toggle('live', mic);
  $('#dict').textContent = dict ? 'Parar ditado' : 'Iniciar ditado';
}

function pushHistory(val) {
  if (dictHistory[dictHistory.length - 1] !== val) {
    dictHistory.push(val);
    if (dictHistory.length > 40) dictHistory.shift();
  }
}

function setDict(b) {
  dict = b;
  const a = $('#notes');
  if (b) {
    dictBase = a.value;
    dictInterimLen = 0;
    pushHistory(dictBase);
    a.focus();
  } else if (dictInterimLen > 0) {
    a.value = dictBase;
    dictInterimLen = 0;
  }
  a.classList.toggle('dictating', b);
  $('#badge').classList.toggle('hide', !b);
  ui();
}

function show(v) {
  screen = v;
  ['home', 'yt', 'notes'].forEach(k => {
    const e = $('#v-' + k);
    e.classList.toggle('hide', k !== v);
    if (k === v) {
      e.classList.remove('enter');
      void e.offsetWidth;
      e.classList.add('enter');
    }
  });
  $('#homeBtn').classList.toggle('hide', v === 'home');
  if (v !== 'notes' && dict) setDict(false);
  tips();
  scrollTo({ top: 0 });
}

/* ---------- YouTube ---------- */
function stage(m) {
  $('#empty').classList.toggle('hide', m !== 'empty');
  $('#cover').classList.toggle('hide', m !== 'cover');
  $('#pl').classList.toggle('hide', m !== 'player');
}

function stop() {
  if (ready) try { pl.stopVideo(); } catch {}
  playing = null;
}

async function search(q) {
  q = q.trim();
  if (!q) return false;
  show('yt');
  $('#q').value = q;
  stop();
  stage('empty');
  $('#res').innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  status('Pesquisando “' + q + '”…', 'busy');

  try {
    const r = await fetch('/api/youtube?q=' + encodeURIComponent(q));
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('application/json')) throw Error('a rota /api/youtube não respondeu (verifique o deploy e as variáveis de ambiente)');
    const d = await r.json();
    if (!r.ok) throw Error(d.error || 'erro ' + r.status);
    const items = d.items || [];

    R = items.map(v => ({ ...v, title: dec(v.title), description: dec(v.description) }));
    i = 0;
    draw();
    status(
      R.length ? R.length + ' vídeos encontrados. Diga “Próximo”, “Vídeo 2” ou “Selecionar vídeo”.' : 'Nenhum vídeo encontrado para “' + q + '”.',
      R.length ? 'ok' : '',
      false,
      true
    );
    return R.length > 0;
  } catch (e) {
    R = [];
    draw();
    status('Erro na pesquisa: ' + e.message, 'err');
    return false;
  }
}

function draw() {
  const box = $('#res');
  box.innerHTML = '';
  if (!R.length) {
    box.innerHTML = '<p class="mut">Nenhum resultado ainda.</p>';
    $('#vt').textContent = '';
    $('#vd').textContent = '';
    $('#pos').textContent = '';
    return;
  }
  R.forEach((x, k) => {
    const b = document.createElement('button');
    b.className = 'row' + (k === i ? ' on' : '');
    b.innerHTML = '<img alt=""><span></span>';
    b.querySelector('img').src = x.thumb;
    b.querySelector('span').textContent = (k + 1) + '. ' + x.title;
    if (x.id === playing) b.insertAdjacentHTML('beforeend', '<i class="eq"><b></b><b></b><b></b></i>');
    b.onclick = () => go(k - i);
    box.append(b);
  });
  const v = R[i];
  $('#cover').src = v.thumb;
  $('#vt').textContent = v.title;
  $('#vd').textContent = v.description || v.channel;
  $('#pos').textContent = (i + 1) + ' de ' + R.length;
  if (!playing) stage('cover');
}

function go(d) {
  if (!R.length) return status('Pesquise um assunto primeiro.');
  i = (i + d + R.length) % R.length;
  stop();
  stage('cover');
  draw();
}

function playIndex(idx) {
  if (!R.length) return status('Pesquise um assunto primeiro.', 'err');
  if (idx < 0 || idx >= R.length) return status('Escolha um número entre 1 e ' + R.length + '.', 'err');
  i = idx;
  playId(R[i]);
}

function playId(v) {
  playing = v.id;
  stage('player');
  status('Reproduzindo: ' + v.title, 'ok');
  if (pl && ready) {
    pl.unMute();
    pl.loadVideoById(v.id);
  } else if (pl) {
    want = v.id;
  } else {
    mk(v.id);
  }
  draw();
  saveList();
}

function mk(id) {
  if (!window.YT || !YT.Player) return setTimeout(() => mk(id), 300);
  want = id;
  pl = new YT.Player('pl', {
    videoId: id,
    playerVars: { autoplay: 1, mute: 1, rel: 0, playsinline: 1 },
    events: {
      onReady: e => {
        ready = true;
        e.target.mute();
        if (want && want !== id) e.target.loadVideoById(want);
        else e.target.playVideo();
      },
      onError: () => status('Este vídeo não pode ser reproduzido aqui. Diga “Próximo”.', 'err'),
      onStateChange: e => {
        if (e.data === 0) {
          const k = list.findIndex(x => x.id === playing);
          if (k >= 0 && list[k + 1]) playId(list[k + 1]);
        }
      }
    }
  });
}

const sel = () => R[i] ? playId(R[i]) : status('Pesquise um vídeo primeiro.', 'err');

function ctl(a, val) {
  if (!ready) return status('Selecione um vídeo primeiro.', 'err');
  const actions = {
    play: () => pl.playVideo(),
    pause: () => pl.pauseVideo(),
    mute: () => pl.mute(),
    unmute: () => { pl.unMute(); pl.setVolume(100); },
    forward: () => pl.seekTo(pl.getCurrentTime() + 10, true),
    back: () => pl.seekTo(Math.max(0, pl.getCurrentTime() - 10), true),
    vol_up: () => { pl.unMute(); pl.setVolume(Math.min(100, (pl.getVolume() || 50) + 20)); },
    vol_down: () => { pl.setVolume(Math.max(0, (pl.getVolume() || 50) - 20)); },
    vol_set: () => { pl.unMute(); pl.setVolume(Math.max(0, Math.min(100, val))); }
  };
  actions[a]();
  status('OK: ' + (val !== undefined ? 'volume ' + val + '%' : a), 'ok');
}

function add(v) {
  if (v && !list.some(x => x.id === v.id)) list.push({ id: v.id, title: v.title, thumb: v.thumb });
}

function addCurrent() {
  if (!R[i]) return status('Pesquise um vídeo primeiro.', 'err');
  add(R[i]);
  saveList();
  status('Adicionado à lista.', 'ok', false, true);
}

function removeCurrent() {
  const target = playing || R[i]?.id;
  if (!target) return status('Nenhum vídeo selecionado.', 'err');
  const before = list.length;
  list = list.filter(x => x.id !== target);
  saveList();
  status(list.length < before ? 'Vídeo removido da lista.' : 'Este vídeo não está na lista.', 'ok');
}

function top5() {
  if (!R.length) return status('Pesquise um assunto primeiro.', 'err');
  R.slice(0, 5).forEach(add);
  saveList();
  status('Lista criada com os ' + Math.min(5, R.length) + ' primeiros vídeos.', 'ok', false, true);
}

function saveList() {
  try { localStorage.setItem('lista', JSON.stringify(list)); } catch {}
  const box = $('#lista');
  box.innerHTML = list.length ? '' : '<p class="mut">Vazia. Adicione vídeos ou diga “Criar lista sobre…”.</p>';
  list.forEach((x, k) => {
    const d = document.createElement('div');
    d.className = 'ctl';
    d.style.margin = '0';
    const b = document.createElement('button');
    b.className = 'row' + (x.id === playing ? ' on' : '');
    b.style.flex = '1';
    b.innerHTML = '<img alt=""><span></span>';
    b.querySelector('img').src = x.thumb;
    b.querySelector('span').textContent = x.title;
    b.onclick = () => playId(x);
    const r = document.createElement('button');
    r.textContent = '×';
    r.setAttribute('aria-label', 'Remover da lista');
    r.onclick = () => { list.splice(k, 1); saveList(); };
    d.append(b, r);
    box.append(d);
  });
}

/* ---------- Ditado Fluido e Edição por Voz ---------- */
const count = () => {
  const n = ($('#notes').value.match(/\S+/g) || []).length;
  $('#count').textContent = n ? n + ' palavras' : '';
};

const stripAccents = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function applySpokenPunctuation(txt) {
  let s = txt.replace(/[.,!?;:…]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';

  s = s.toLowerCase();

  s = s
    .replace(/\s*\bponto de interroga[cç][aã]o\b/gi, '?')
    .replace(/\s*\binterroga[cç][aã]o\b/gi, '?')
    .replace(/\s*\bponto de exclama[cç][aã]o\b/gi, '!')
    .replace(/\s*\bexclama[cç][aã]o\b/gi, '!')
    .replace(/\s*\bponto e v[ií]rgula\b/gi, ';')
    .replace(/\s*\bdois pontos\b/gi, ':')
    .replace(/\s*\bretic[eê]ncias\b/gi, '...')
    .replace(/\s*\bponto final\b/gi, '.')
    .replace(/^ponto$/i, '.')
    .replace(/\s*\bv[ií]rgula\b/gi, ',')
    .replace(/\s*\bnovo par[aá]grafo\b\s*/gi, '\n\n')
    .replace(/\s*\b(?:nova|pr[oó]xima|pular) linha\b\s*/gi, '\n')
    .replace(/\s*\btravess[aã]o\b\s*/gi, ' — ')
    .replace(/\s*\babr(?:e|ir) par[eê]nteses\b\s*/gi, ' (')
    .replace(/\s*\bfech(?:a|ar) par[eê]nteses\b/gi, ')')
    .replace(/([.!?,;:])([^\s\n.!?,;:)])/g, '$1 $2');

  return s;
}

function formatDictationChunk(base, rawText) {
  let chunk = applySpokenPunctuation(rawText);
  if (!chunk) return '';

  const needsCap = !base.trim() || /[.!?]\s*$/.test(base) || /\n\s*$/.test(base);
  if (needsCap) {
    chunk = chunk.replace(/^([a-zà-ÿ])/, (_, c) => c.toUpperCase());
  }
  chunk = chunk.replace(/([.!?]\s+|\n)([a-zà-ÿ])/g, (_, p1, p2) => p1 + p2.toUpperCase());

  const noSpaceBefore = !base || /[\s\n(—]$/.test(base) || /^[.,!?;:)\n]/.test(chunk);
  return (noSpaceBefore ? '' : ' ') + chunk;
}

function deleteLastWords(n = 1) {
  const a = $('#notes');
  if (!a.value.trim()) return status('O texto já está vazio.', 'err');
  pushHistory(a.value);
  let val = a.value;
  for (let k = 0; k < n; k++) {
    val = val.replace(/\s*[^\s\n]+[.,!?;:…]*\s*$/, '');
  }
  a.value = val;
  dictBase = val;
  dictInterimLen = 0;
  count();
  status(n === 1 ? 'Última palavra apagada.' : `Últimas ${n} palavras apagadas.`, 'ok');
}

function removeSpecificWord(target) {
  const a = $('#notes');
  const text = a.value;
  const cleanTarget = stripAccents(target.trim().toLowerCase());
  if (!cleanTarget || !text.trim()) return false;

  const matches = [...text.matchAll(/[A-Za-zÀ-ÿ0-9_-]+/g)];
  let found = null;
  for (let k = matches.length - 1; k >= 0; k--) {
    if (stripAccents(matches[k][0].toLowerCase()) === cleanTarget) {
      found = matches[k];
      break;
    }
  }

  if (!found) {
    status(`Não encontrei a palavra “${target}” no texto.`, 'err');
    return true;
  }

  pushHistory(text);
  let start = found.index;
  let end = start + found[0].length;

  if (/[.,!?;:]/.test(text[end] || '')) end++;

  if (start > 0 && text[start - 1] === ' ') start--;
  else if (text[end] === ' ') end++;

  let updated = text.slice(0, start) + text.slice(end);
  updated = updated.replace(/^ +/, '').replace(/ ([.,!?;:])/g, '$1');

  a.value = updated;
  dictBase = updated;
  dictInterimLen = 0;
  count();
  status(`Palavra “${found[0]}” apagada.`, 'ok');
  return true;
}

function replaceSpecificWord(oldWord, newWord) {
  const a = $('#notes');
  const text = a.value;
  const cleanOld = stripAccents(oldWord.trim().toLowerCase());
  const replacement = newWord.trim().toLowerCase();
  if (!cleanOld || !replacement || !text.trim()) return false;

  const matches = [...text.matchAll(/[A-Za-zÀ-ÿ0-9_-]+/g)];
  let found = null;
  for (let k = matches.length - 1; k >= 0; k--) {
    if (stripAccents(matches[k][0].toLowerCase()) === cleanOld) {
      found = matches[k];
      break;
    }
  }

  if (!found) {
    status(`Não encontrei “${oldWord}” para substituir.`, 'err');
    return true;
  }

  pushHistory(text);
  const original = found[0];
  const finalReplacement = /^[A-ZÀ-Ý]/.test(original)
    ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
    : replacement;

  const updated = text.slice(0, found.index) + finalReplacement + text.slice(found.index + original.length);
  a.value = updated;
  dictBase = updated;
  dictInterimLen = 0;
  count();
  status(`Substituído “${original}” por “${finalReplacement}”.`, 'ok');
  return true;
}

function undoLastEdit() {
  const a = $('#notes');
  if (!dictHistory.length) return status('Nada para desfazer.', 'err');
  const prev = dictHistory.pop();
  a.value = prev;
  dictBase = prev;
  dictInterimLen = 0;
  count();
  status('Última alteração desfeita.', 'ok');
}

function clearNoteText() {
  const a = $('#notes');
  if (a.value) pushHistory(a.value);
  a.value = '';
  dictBase = '';
  dictInterimLen = 0;
  count();
  status('Texto apagado. Diga “Desfazer” se precisar voltar.', 'ok');
}

function tryDictationCommand(rawText) {
  const n = norm(rawText);
  if (!n) return true;

  if (/^(?:parar|encerrar|desligar|pausar|sair\s+do)\s+ditado$/.test(n)) {
    act('dictate_stop');
    return true;
  }
  if (/^(?:salvar|baixar|guardar)\s+(?:a\s+)?anotacao$/.test(n)) {
    act('note_save');
    return true;
  }

  if (/^(?:apagar|limpar|excluir|remover|zerar)\s+(?:o\s+|todo\s+o\s+|esse\s+|este\s+)?texto$/.test(n) || /^(?:apagar|limpar)\s+tudo$/.test(n)) {
    clearNoteText();
    return true;
  }

  if (/^(?:desfazer|voltar\s+texto|desfazer\s+ultima\s+acao)$/.test(n)) {
    undoLastEdit();
    return true;
  }

  if (/^(?:apagar|remover|excluir)\s+(?:a\s+)?ultima\s+linha$/.test(n)) {
    const a = $('#notes');
    pushHistory(a.value);
    a.value = a.value.replace(/\n?[^\n]*$/, '');
    dictBase = a.value;
    dictInterimLen = 0;
    count();
    status('Última linha apagada.', 'ok');
    return true;
  }
  if (/^(?:apagar|remover|excluir)\s+(?:a\s+)?ultima\s+frase$/.test(n)) {
    const a = $('#notes');
    pushHistory(a.value);
    a.value = a.value.replace(/(?:^|[.!?\n])\s*[^.!?\n]*[.!?]?\s*$/, '');
    dictBase = a.value;
    dictInterimLen = 0;
    count();
    status('Última frase apagada.', 'ok');
    return true;
  }

  const multiDel = n.match(/^(?:apagar|remover|excluir)\s+(?:as\s+)?(?:ultimas\s+)?(\d+|duas|tres|quatro|cinco)\s+palavras$/);
  if (multiDel) {
    const map = { duas: 2, tres: 3, quatro: 4, cinco: 5 };
    const qty = map[multiDel[1]] || parseInt(multiDel[1], 10) || 1;
    deleteLastWords(qty);
    return true;
  }

  if (/^(?:apagar|apague|remover|remova|excluir|corrigir)(?:\s+(?:a\s+)?(?:ultima\s+)?palavra|\s+isso|\s+essa\s+palavra)?$/.test(n)) {
    deleteLastWords(1);
    return true;
  }

  const repMatch = rawText.replace(/[.,!?;:…]+/g, '').trim().match(/^(?:trocar|substituir|corrigir)\s+(?:a\s+palavra\s+)?([A-Za-zÀ-ÿ0-9_-]+)\s+(?:por|para)\s+([A-Za-zÀ-ÿ0-9_-]+)$/i);
  if (repMatch) {
    return replaceSpecificWord(repMatch[1], repMatch[2]);
  }

  const specExplicit = rawText.replace(/[.,!?;:…]+/g, '').trim().match(/^(?:apagar|apague|remover|remova|excluir)\s+(?:a\s+)?palavra\s+([A-Za-zÀ-ÿ0-9_-]+)$/i);
  if (specExplicit) {
    return removeSpecificWord(specExplicit[1]);
  }

  const specDirect = rawText.replace(/[.,!?;:…]+/g, '').trim().match(/^(?:apagar|apague|remover|remova)\s+([A-Za-zÀ-ÿ0-9_-]+)$/i);
  if (specDirect && !/^(?:ditado|tudo|texto|linha|frase|palavra)$/i.test(norm(specDirect[1]))) {
    return removeSpecificWord(specDirect[1]);
  }

  return false;
}

function updateDictationInterim(interimText) {
  const a = $('#notes');
  if (dictInterimLen === 0) dictBase = a.value;

  const n = norm(interimText);
  if (/^(?:apagar|apague|remover|remova|excluir|limpar|desfazer|parar ditado|salvar anotacao|trocar|substituir)/.test(n)) {
    return;
  }

  const formatted = formatDictationChunk(dictBase, interimText);
  a.value = dictBase + formatted;
  dictInterimLen = formatted.length;
  a.scrollTop = a.scrollHeight;
}

function handleDictationFinal(rawText) {
  const a = $('#notes');
  if (dictInterimLen > 0) {
    a.value = dictBase;
    dictInterimLen = 0;
  } else {
    dictBase = a.value;
  }

  if (tryDictationCommand(rawText)) return;

  pushHistory(dictBase);
  const addition = formatDictationChunk(dictBase, rawText);
  a.value = dictBase + addition;
  dictBase = a.value;
  a.scrollTop = a.scrollHeight;
  count();
}

function saveNote() {
  setDict(false);
  const t = $('#notes').value;
  if (!t.trim()) return status('A anotação está vazia.', 'err');
  const d = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-'),
    u = URL.createObjectURL(new Blob([t], { type: 'text/plain' })),
    a = document.createElement('a');
  a.href = u;
  a.download = 'Anotacao ' + d + '.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
  status('Anotação salva em Downloads.', 'ok', false, true);
}

/* ---------- Comandos Gerais ---------- */
const SITES = {
  gmail: 'https://mail.google.com',
  github: 'https://github.com',
  chatgpt: 'https://chatgpt.com',
  google: 'https://www.google.com',
  whatsapp: 'https://web.whatsapp.com',
  spotify: 'https://open.spotify.com',
  maps: 'https://maps.google.com',
  tradutor: 'https://translate.google.com',
  wikipedia: 'https://pt.wikipedia.org'
};

const ORDINALS = {
  primeiro: 1, primeira: 1, um: 1, '1': 1,
  segundo: 2, segunda: 2, dois: 2, '2': 2,
  terceiro: 3, terceira: 3, tres: 3, '3': 3,
  quarto: 4, quarta: 4, quatro: 4, '4': 4,
  quinto: 5, quinta: 5, cinco: 5, '5': 5,
  sexto: 6, sexta: 6, seis: 6, '6': 6,
  setimo: 7, setima: 7, sete: 7, '7': 7,
  oitavo: 8, oitava: 8, oito: 8, '8': 8,
  nono: 9, nona: 9, nove: 9, '9': 9,
  decimo: 10, decima: 10, dez: 10, '10': 10
};

const LOCAL = [
  [/^(?:avancar|pular)(?:\s+para\s+frente|\s+10(?:\s+segundos)?)?$/, 'forward'],
  [/^(?:voltar\s+10(?:\s+segundos)?|rebobinar|retroceder)$/, 'back'],
  [/^(?:pausar|parar)(?:\s+(?:o\s+)?video)?$/, 'pause'],
  [/^(?:reproduzir|dar\s+play|continuar(?:\s+assistindo)?|retomar)(?:\s+(?:o\s+)?video)?$/, 'play'],
  [/^(?:silenciar|mutar|deixar\s+mudo|mudo)(?:\s+(?:o\s+)?video)?$/, 'mute'],
  [/^(?:ativar\s+som|quero\s+ouvir|tirar\s+do\s+mudo|desmutar)$/, 'unmute'],
  [/^(?:aumentar|subir)\s+(?:o\s+)?volume$/, 'vol_up'],
  [/^(?:diminuir|abaixar|baixar)\s+(?:o\s+)?volume$/, 'vol_down'],
  [/^(?:proximo|pular|passar|avancar)(?:\s+video)?$/, 'next'],
  [/^(?:anterior|voltar\s+video|video\s+anterior)$/, 'prev'],
  [/^(?:selecionar|abrir|escolher|tocar|assistir)(?:\s+(?:o\s+|esse\s+|este\s+)?)?video$/, 'select'],
  [/^(?:tocar|reproduzir|iniciar)\s+(?:a\s+|minha\s+)?(?:lista|playlist)$/, 'play_list'],
  [/^(?:adicionar|colocar|salvar|incluir)(?:\s+(?:este\s+|esse\s+|o\s+)?video)?\s+(?:a|na|em)\s+(?:minha\s+)?lista$/, 'add_playlist'],
  [/^(?:remover|tirar|excluir)(?:\s+(?:este\s+|esse\s+|o\s+)?video)?\s+(?:da|de)\s+(?:minha\s+)?lista$/, 'remove_playlist'],
  [/^(?:criar\s+)?lista\s+com\s+os\s+(?:5|cinco)(?:\s+primeiros)?$/, 'top5'],
  [/^(?:limpar|apagar|esvaziar)\s+(?:a\s+|minha\s+)?lista$/, 'clear_list'],
  [/^(?:confirmar|sim|pode\s+pesquisar)$/, 'confirm'],
  [/^(?:cancelar|nao)$/, 'cancel'],
  [/^(?:iniciar|comecar|ligar)\s+ditado$/, 'dictate_start'],
  [/^(?:parar|encerrar|desligar)\s+ditado$/, 'dictate_stop'],
  [/^salvar\s+anotacao$/, 'note_save'],
  [/^(?:voltar|inicio|tela\s+inicial)$/, 'home'],
  [/^(?:sair|fechar(?:\s+o)?\s+aplicativo)$/, 'exit'],
  [/^(?:abrir|ir\s+para\s+o?)\s+youtube$/, 'open_youtube'],
  [/^pesquisar\s+no\s+youtube$/, 'search_youtube'],
  [/^(?:pesquisar|buscar|procurar)\s+no\s+google$/, 'search_google'],
  [/^(?:abrir\s+)?(?:bloco\s+de\s+(?:anotacoes|notas)|anotacoes)$/, 'open_notes'],
  [/^(?:modo|tema)\s+escuro$/, 'theme_dark'],
  [/^(?:modo|tema)\s+claro$/, 'theme_light'],
  [/^(?:trocar|alternar|mudar)\s+(?:o\s+)?tema$/, 'theme_toggle'],
  [/^rolar\s+para\s+baixo$/, 'scroll_down'],
  [/^rolar\s+para\s+cima$/, 'scroll_up'],
  [/^(?:ir\s+para\s+o\s+)?topo$/, 'scroll_top'],
  [/^(?:ativar|ligar)\s+(?:a\s+)?voz(?:\s+do\s+assistente)?$/, 'tts_on'],
  [/^(?:desativar|desligar|silenciar)\s+(?:a\s+)?voz(?:\s+do\s+assistente)?$/, 'tts_off'],
  [/pasta\s+do\s+projeto/, 'open_folder']
];

function matchLocal(t) {
  const n = norm(t);
  if (!n) return null;

  const site = n.match(/^abrir\s+(?:o\s+)?(gmail|github|chat\s?gpt|google|whatsapp|spotify|maps|google\s+maps|tradutor|wikipedia)$/);
  if (site) return { intent: 'open_site', target: site[1].replace(/\s+/g, '').replace('googlemaps', 'maps') };

  const direct = LOCAL.find(([re]) => re.test(n));
  if (direct) return { intent: direct[1] };

  const vol = n.match(/^(?:colocar\s+|definir\s+)?volume(?:\s+em|\s+para)?\s+(\d{1,3})(?:\s+por\s+cento)?$/);
  if (vol) return { intent: 'vol_set', query: Number(vol[1]) };

  const vidNum = n.match(/^(?:(?:tocar|abrir|selecionar|escolher)\s+(?:o\s+)?)?(?:video\s+(?:numero\s+)?([a-z0-9]+)|([a-z0-9]+)\s+video)$/);
  if (vidNum) {
    const token = vidNum[1] || vidNum[2];
    const num = ORDINALS[token] || parseInt(token, 10);
    if (num >= 1 && num <= 10) return { intent: 'play_index', query: num - 1 };
  }

  const quickNote = t.trim().match(/^(?:anotar|escrever\s+nota|nova\s+anotacao)\s+(.+)$/i);
  if (quickNote && quickNote[1]) return { intent: 'quick_note', query: quickNote[1].trim() };

  const wiki = n.match(/^(?:pesquisar|buscar|procurar)\s+na\s+wikipedia(?:\s+(?:sobre|por))?\s+(.+)$/);
  if (wiki && wiki[1]) return { intent: 'search_wiki', query: wiki[1].trim() };

  const gSrch1 = n.match(/^(?:pesquisar|pesquise|pesquisa|buscar|busque|busca|procurar|procure|procura)\s+no\s+google(?:\s+(?:sobre|por))?\s+(.+)$/);
  if (gSrch1 && gSrch1[1]) return { intent: 'search_google', query: gSrch1[1].trim() };

  const gSrch2 = n.match(/^(?:pesquisar|pesquise|pesquisa|buscar|busque|busca|procurar|procure|procura)(?:\s+(?:sobre|por))?\s+(.+?)\s+no\s+google$/);
  if (gSrch2 && gSrch2[1]) return { intent: 'search_google', query: gSrch2[1].trim() };

  const gSrch3 = n.match(/^google\s+(.+)$/);
  if (gSrch3 && gSrch3[1]) return { intent: 'search_google', query: gSrch3[1].trim() };

  const mkList = n.match(/^(?:criar|crie|cria|fazer|faca|faz|montar|monte|gerar|gere)\s+(?:uma\s+)?(?:lista|playlist)(?:\s+(?:de\s+videos|videos|sobre|de|com|para))?\s+(.+)$/);
  if (mkList && mkList[1]) return { intent: 'make_list', query: mkList[1].trim() };

  const srch = n.match(/^(?:pesquisar|pesquise|pesquisa|buscar|busque|busca|procurar|procure|procura)(?:\s+no\s+youtube)?(?:\s+(?:videos?\s+(?:de|sobre)|sobre|por))?\s+(.+?)(?:\s+no\s+youtube)?$/);
  if (srch && srch[1] && srch[1] !== 'no youtube') return { intent: 'search_youtube', query: srch[1].trim() };

  return null;
}

async function handle(t) {
  t = t.trim();
  if (!t) return;
  heard(t);
  const n = norm(t);

  if (dict) return handleDictationFinal(t);

  if (screen === 'notes' && tryDictationCommand(t)) return;

  if (pending === 'query' && !/^cancelar/.test(n)) {
    $('#q').value = t;
    pending = 'confirm';
    return status('Pesquisar “' + t + '”? Diga Confirmar ou Cancelar.', '', false, true);
  }

  if (pending === 'google_query' && !/^cancelar/.test(n)) {
    pending = null;
    return act('search_google', t);
  }

  const localCmd = matchLocal(t);
  if (localCmd) return act(localCmd.intent, localCmd.query, localCmd.target);

  status('Interpretando…', 'busy');
  try {
    const r = await fetch('/api/interpret', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: t, screen, hasVideo: ready })
    });
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('application/json')) throw Error('Backend indisponível');
    const d = await r.json();
    if (!r.ok) throw Error(d.error || 'erro');
    act(d.intent, d.query, d.target);
  } catch (err) {
    const cfg = /GEMINI|Backend|Falha/.test(err.message) ? '(' + err.message + ') ' : '';
    status('Não entendi “' + t + '”. ' + cfg + 'Diga: “Criar lista sobre comida”, “Pesquisar no Google...” ou “Iniciar ditado”.', 'err');
  }
}

async function act(k, q, tg) {
  switch (k) {
    case 'open_youtube':
      show('yt');
      status('YouTube aberto. Digite ou diga o assunto.', 'ok', false, true);
      break;
    case 'search_youtube':
      if (q) search(q);
      else {
        show('yt');
        pending = 'query';
        status('Qual assunto você quer pesquisar?', '', false, true);
      }
      break;
    case 'make_list': {
      if (!q) return status('Diga o assunto da lista. Ex: “Criar lista sobre comida”.', 'err');
      const ok = await search(q);
      if (ok && R.length) {
        R.slice(0, 5).forEach(add);
        saveList();
        status('Lista criada com ' + Math.min(5, R.length) + ' vídeos sobre “' + q + '”.', 'ok', false, true);
      }
      break;
    }
    case 'play_index': playIndex(q); break;
    case 'play_list':
      if (!list.length) return status('Sua lista está vazia. Diga “Criar lista sobre...”.', 'err');
      show('yt');
      playId(list[0]);
      break;
    case 'top5': top5(); break;
    case 'clear_list': list = []; saveList(); status('Lista limpa.', 'ok', false, true); break;
    case 'next': go(1); break;
    case 'prev': go(-1); break;
    case 'select': sel(); break;
    case 'add_playlist': addCurrent(); break;
    case 'remove_playlist': removeCurrent(); break;
    case 'play': case 'pause': case 'mute': case 'unmute': case 'forward': case 'back': case 'vol_up': case 'vol_down':
      ctl(k);
      break;
    case 'vol_set': ctl('vol_set', q); break;
    case 'search_google': {
      if (!q) {
        pending = 'google_query';
        return status('O que você quer pesquisar no Google?', '', false, true);
      }
      const url = 'https://www.google.com/search?q=' + encodeURIComponent(q);
      if (!window.open(url, '_blank')) {
        status('O navegador bloqueou a aba. <a href="' + url + '" target="_blank" rel="noopener">Ver pesquisa “' + q + '” no Google</a>', '', true);
      } else {
        status('Pesquisando “' + q + '” no Google.', 'ok', false, true);
      }
      break;
    }
    case 'search_wiki': {
      const url = 'https://pt.wikipedia.org/w/index.php?search=' + encodeURIComponent(q);
      if (!window.open(url, '_blank')) {
        status('O navegador bloqueou a aba. <a href="' + url + '" target="_blank" rel="noopener">Ver “' + q + '” na Wikipédia</a>', '', true);
      } else {
        status('Pesquisando “' + q + '” na Wikipédia.', 'ok', false, true);
      }
      break;
    }
    case 'open_notes': show('notes'); status('Bloco de anotações aberto.', 'ok'); break;
    case 'quick_note':
      show('notes');
      handleDictationFinal(q);
      status('Texto adicionado às anotações.', 'ok', false, true);
      break;
    case 'dictate_start':
      show('notes');
      setDict(true);
      if (!mic) micOn();
      status('Ditado fluido ligado. Fale normalmente ou diga “Parar ditado”.', 'ok', false, true);
      break;
    case 'dictate_stop':
      setDict(false);
      status('Ditado encerrado.', 'ok', false, true);
      break;
    case 'note_save': saveNote(); break;
    case 'theme_dark':
      document.documentElement.dataset.theme = 'dark';
      try { localStorage.setItem('tema', 'dark'); } catch {}
      status('Tema escuro ativado.', 'ok');
      break;
    case 'theme_light':
      document.documentElement.dataset.theme = 'light';
      try { localStorage.setItem('tema', 'light'); } catch {}
      status('Tema claro ativado.', 'ok');
      break;
    case 'theme_toggle': $('#theme').click(); status('Tema alternado.', 'ok'); break;
    case 'scroll_down': window.scrollBy({ top: 420, behavior: 'smooth' }); break;
    case 'scroll_up': window.scrollBy({ top: -420, behavior: 'smooth' }); break;
    case 'scroll_top': window.scrollTo({ top: 0, behavior: 'smooth' }); break;
    case 'tts_on': tts = true; status('Resposta por voz ativada.', 'ok', false, true); break;
    case 'tts_off': tts = false; if ('speechSynthesis' in window) speechSynthesis.cancel(); status('Resposta por voz desativada.'); break;
    case 'open_site': {
      const u = SITES[tg];
      if (!u) return status('Site não reconhecido.', 'err');
      if (!window.open(u, '_blank')) status('O navegador bloqueou a janela. <a href="' + u + '" target="_blank" rel="noopener">Abrir ' + tg + '</a>', '', true);
      else status('Abrindo ' + tg + '.', 'ok');
      break;
    }
    case 'open_folder': status('“Abrir pasta do projeto” só existe no app desktop.'); break;
    case 'home': show('home'); status('Tela inicial.'); break;
    case 'exit': pending = 'exit'; status('Encerrar o assistente? Diga Confirmar ou Cancelar.', '', false, true); break;
    case 'confirm':
      if (pending === 'confirm') {
        pending = null;
        search($('#q').value);
      } else if (pending === 'exit') {
        pending = null;
        micOff();
        show('home');
        status('Assistente encerrado. Clique em “Ligar microfone” para voltar.');
      } else status('Nada para confirmar.');
      break;
    case 'cancel': pending = null; setDict(false); status('Cancelado.'); break;
    default: status('Comando não reconhecido.', 'err');
  }
}

/* ---------- Microfone ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

async function getStream() {
  if (stream) return stream;
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  an = ctx.createAnalyser();
  an.fftSize = 64;
  ctx.createMediaStreamSource(stream).connect(an);
  if (ctx.state === 'suspended') await ctx.resume();
  return stream;
}

function stopStream() {
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
  if (ctx) ctx.close().catch(() => {});
  ctx = null;
  an = null;
}

function micFail(msg) {
  mic = false;
  speakingPulse = 0;
  if (rec) { rec.onend = null; try { rec.abort(); } catch {} rec = null; }
  stopStream();
  ui();
  status(msg, 'err');
}

function micOn() {
  if (mic) return;
  if (!window.isSecureContext) {
    return status('O microfone só funciona em HTTPS ou localhost.', 'err');
  }
  if (!SR && !navigator.mediaDevices) {
    return status('Este navegador não suporta reconhecimento de voz. Use Google Chrome ou Microsoft Edge.', 'err');
  }
  mic = true;
  ui();
  if (SR) {
    startRecognition();
  } else {
    startFallback();
  }
}

function startRecognition() {
  status('Iniciando microfone…', 'busy');
  if (rec) {
    rec.onend = null;
    try { rec.abort(); } catch {}
  }

  rec = new SR();
  rec.lang = 'pt-BR';
  rec.continuous = !MOBILE;
  rec.interimResults = true;
  rec.maxAlternatives = 3;

  rec.onstart = () => {
    retryDelay = 180;
    status(dict ? 'Ditado fluido ligado. Pode falar.' : 'Microfone ligado. Pode falar.', 'ok');
  };

  rec.onsoundstart = () => {
    speakingPulse = 0.75;
  };

  rec.onsoundend = () => {
    speakingPulse = 0.15;
  };

  rec.onresult = e => {
    retryDelay = 180;
    speakingPulse = 0.9;
    if ($('#st').dataset.kind === 'err' || $('#st').dataset.kind === 'busy') {
      status(dict ? 'Ditado fluido ligado. Pode falar.' : 'Microfone ligado. Pode falar.', 'ok');
    }

    let interim = '';
    for (let k = e.resultIndex; k < e.results.length; k++) {
      const res = e.results[k];
      if (res.isFinal) {
        speakingPulse = 0.2;
        const alts = [...res].map(a => a.transcript.trim()).filter(Boolean);
        const best = dict ? alts[0] : (alts.find(t => matchLocal(t)) || alts[0]);
        if (best) handle(best);
      } else {
        interim += res[0].transcript;
      }
    }
    if (interim) {
      const cleanInterim = interim.trim();
      heard(cleanInterim, true);
      if (dict) updateDictationInterim(cleanInterim);
    }
  };

  rec.onend = () => {
    speakingPulse = 0;
    if (mic && rec) {
      setTimeout(() => {
        try {
          if (mic && rec) rec.start();
        } catch {
          micFail('O microfone foi pausado pelo navegador. Clique em “Ligar microfone” para retomar.');
        }
      }, retryDelay);
    }
  };

  rec.onerror = e => {
    speakingPulse = 0;
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    if (/not-allowed|service-not-allowed/.test(e.error)) {
      micFail('Microfone bloqueado. Clique no cadeado ao lado do endereço, permita o microfone e tente de novo.');
    } else if (e.error === 'audio-capture') {
      micFail('Nenhum microfone encontrado ou outro aplicativo está usando o áudio.');
    } else if (e.error === 'language-not-supported') {
      micFail('Este navegador não reconhece português do Brasil por voz.');
    } else if (e.error === 'network') {
      retryDelay = 1500;
      status('Sem conexão com o serviço de voz do navegador. Tentando de novo…', 'busy');
    } else {
      retryDelay = 1000;
      status('Erro de voz (' + e.error + '). Tentando de novo…', 'busy');
    }
  };

  try {
    rec.start();
  } catch (err) {
    micFail('Clique no botão “Ligar microfone” para ativar a voz.');
  }
}

async function startFallback() {
  try {
    await getStream();
  } catch {
    return micFail('Permita o microfone no navegador e clique em “Ligar microfone”.');
  }
  status('Microfone ligado. Pode falar.', 'ok');
  fallback();
}

function micOff() {
  mic = false;
  speakingPulse = 0;
  ui();
  if (rec) {
    rec.onend = null;
    try { rec.stop(); } catch {}
    rec = null;
  }
  stopStream();
  status('Microfone desligado.');
  heard('');
}

async function fallback() {
  while (mic && stream) {
    const mr = new MediaRecorder(stream), ch = [];
    mr.ondataavailable = e => ch.push(e.data);
    const end = new Promise(r => mr.onstop = r);
    mr.start();
    await new Promise(r => setTimeout(r, 5000));
    mr.stop();
    await end;
    const b = new Blob(ch, { type: mr.mimeType });
    if (b.size > 6000) send(b);
  }
}

async function send(b) {
  const u = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let k = 0; k < u.length; k += 8192) s += String.fromCharCode(...u.subarray(k, k + 8192));
  try {
    const r = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: btoa(s), mime: b.type })
    });
    const d = await r.json();
    if (d.text) handle(d.text);
  } catch {}
}

/* medidor de voz */
const cv = $('#wave'), g = cv.getContext('2d');
(function frame() {
  const w = cv.width, h = cv.height, n = 16, bw = w / n, d = an ? new Uint8Array(an.frequencyBinCount) : null;
  let sum = 0;
  if (d) an.getByteFrequencyData(d);
  g.clearRect(0, 0, w, h);
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(mic ? '--acc' : '--line');
  const now = performance.now() / 180;
  for (let k = 0; k < n; k++) {
    let v = d ? d[k] / 255 : 0;
    if (!d && mic) {
      const base = speakingPulse > 0 ? speakingPulse : 0.12;
      v = base * (0.45 + 0.55 * Math.abs(Math.sin(now + k * 0.6)));
    }
    sum += v;
    const bh = Math.max(3, v * h);
    g.fillRect(k * bw + 2, (h - bh) / 2, bw - 4, bh);
  }
  speakingPulse *= 0.94;
  lv += (sum / n - lv) * .2;
  $('.dock').style.setProperty('--lv', lv.toFixed(3));
  requestAnimationFrame(frame);
})();

/* ---------- Eventos e interatividade ---------- */
$('#mic').onclick = () => mic ? micOff() : micOn();
$('#homeBtn').onclick = () => act('home');
$('#theme').onclick = () => {
  const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = n;
  try { localStorage.setItem('tema', n); } catch {}
};
$$('[data-go]').forEach(b => b.onclick = () => show(b.dataset.go));
$$('[data-cmd]').forEach(b => b.onclick = () => handle(b.dataset.cmd));
$('#sf').onsubmit = e => { e.preventDefault(); search($('#q').value); };
$('#cf').onsubmit = e => { e.preventDefault(); handle($('#cmd').value); $('#cmd').value = ''; };
if ($('#gf')) $('#gf').onsubmit = e => { e.preventDefault(); act('search_google', $('#gq').value); $('#gq').value = ''; };
$('#prev').onclick = () => go(-1);
$('#next').onclick = () => go(1);
$('#sel').onclick = sel;
$('#add').onclick = addCurrent;
$('#top5').onclick = top5;
$('#dict').onclick = () => act(dict ? 'dictate_stop' : 'dictate_start');
if ($('#undoWord')) $('#undoWord').onclick = () => deleteLastWords(1);
if ($('#undoEdit')) $('#undoEdit').onclick = undoLastEdit;
$('#save').onclick = saveNote;
$('#notes').oninput = () => {
  if (dictInterimLen === 0) dictBase = $('#notes').value;
  count();
};
$('#clr').onclick = () => {
  if (confirm('Apagar o texto atual?')) clearNoteText();
};
$('#open').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  const f = e.target.files[0];
  if (f) {
    $('#notes').value = await f.text();
    dictBase = $('#notes').value;
    dictInterimLen = 0;
    dictHistory = [dictBase];
    count();
  }
};

document.addEventListener('pointerdown', e => {
  if (ctx && ctx.state === 'suspended') ctx.resume();
  const b = e.target.closest('button');
  if (!b) return;
  const r = b.getBoundingClientRect();
  b.style.setProperty('--x', e.clientX - r.left + 'px');
  b.style.setProperty('--y', e.clientY - r.top + 'px');
  b.classList.remove('rip');
  void b.offsetWidth;
  b.classList.add('rip');
});

document.addEventListener('pointermove', e => {
  const c = e.target.closest('.card');
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', e.clientX - r.left + 'px');
  c.style.setProperty('--my', e.clientY - r.top + 'px');
});

document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA/.test(e.target.tagName);
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); $('#cmd').focus(); }
  else if (e.key.toLowerCase() === 'm') $('#mic').click();
  else if (screen === 'yt' && e.key === 'ArrowRight') go(1);
  else if (screen === 'yt' && e.key === 'ArrowLeft') go(-1);
});

saveList();
ui();
tips();
count();
status('Clique em “Ligar microfone” (ou aperte M) para falar.');
