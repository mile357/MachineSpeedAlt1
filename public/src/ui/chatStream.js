/**
 * UI-Only Team Chat Stream & Ambient Idle Bark Controller (chatStream.js)
 * Decoupled from state.speed and state.rngState so chat flavor never perturbs simulation determinism.
 */

const BARK_INTERVAL_SEC = 10.0;
const MAX_CHAT_FEED = 60;
const OFFICE_SPEAKERS = ['CEO', 'CFO', 'HR Desk', 'Office Pup', 'IT Desk'];

function shuffleArray(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function isInitialWelcomeMemo(entry) {
  return Boolean(
    entry &&
    entry.id === 'memo_0_1' &&
    entry.sender === 'CEO' &&
    entry.senderKind === 'exec'
  );
}

export function createChatStream({ barks = [], audio }) {
  let chatFeed = [];
  const seenMemoIds = new Set();
  let idleChatSec = 0;
  let uiChatSeq = 0;
  let barkDeck = [];
  let lastBarkSpeaker = '';
  let tutorialChimeTimer = null;

  function trimChatFeed() {
    if (chatFeed.length > MAX_CHAT_FEED) {
      chatFeed = chatFeed.slice(-MAX_CHAT_FEED);
    }
  }

  function clearTutorialChimeTimer() {
    if (tutorialChimeTimer) {
      clearTimeout(tutorialChimeTimer);
      tutorialChimeTimer = null;
    }
  }

  function syncEngineMemos(state, { tutorialEnabled = false } = {}) {
    const ordered = (state.memoLog || []).slice().reverse();
    let added = false;
    for (const entry of ordered) {
      const key = entry.id || `${entry.month ?? state.month}:${entry.text}`;
      if (seenMemoIds.has(key)) continue;
      seenMemoIds.add(key);
      if (tutorialEnabled && isInitialWelcomeMemo(entry)) continue;
      chatFeed.push({
        id: key,
        month: entry.month ?? state.month,
        sender: entry.sender || (entry.isAlertNotice ? 'ALERT' : 'Ops'),
        senderKind: entry.senderKind || (entry.isAlertNotice ? 'alert' : 'exec'),
        text: String(entry.text || ''),
        tone: entry.tone || 'info',
        isAlertNotice: Boolean(entry.isAlertNotice),
        isBark: Boolean(entry.isBark)
      });
      added = true;
    }
    if (added) {
      trimChatFeed();
      idleChatSec = 0;
    }
    return added;
  }

  function reset(state, { tutorialEnabled = false } = {}) {
    chatFeed = [];
    seenMemoIds.clear();
    idleChatSec = 0;
    lastBarkSpeaker = '';
    syncEngineMemos(state, { tutorialEnabled });
  }

  function stripInitialWelcome() {
    chatFeed = chatFeed.filter((m) => !isInitialWelcomeMemo(m));
  }

  function pushUiChat(state, { sender, senderKind = 'exec', text, tone = 'info', isBark = false }) {
    uiChatSeq += 1;
    chatFeed.push({
      id: `uichat_${uiChatSeq}`,
      month: state.month,
      sender,
      senderKind,
      text,
      tone,
      isAlertNotice: false,
      isBark
    });
    trimChatFeed();
    idleChatSec = 0;
  }

  function pushTutorialChat(state, msg, { delayChimeMs = 0 } = {}) {
    if (!msg) return;
    uiChatSeq += 1;
    chatFeed.push({
      id: `uichat_${uiChatSeq}`,
      month: state.month,
      sender: msg.sender || 'CEO',
      senderKind: 'ceo',
      text: msg.text,
      tone: 'tutorial',
      badge: msg.badge || 'TIP',
      isAlertNotice: false,
      isBark: false,
      isTutorial: true
    });
    trimChatFeed();
    idleChatSec = 0;
    if (delayChimeMs > 0) {
      clearTutorialChimeTimer();
      tutorialChimeTimer = setTimeout(() => {
        tutorialChimeTimer = null;
        audio.playChime('tutorial');
      }, delayChimeMs);
    } else {
      audio.playChime('tutorial');
    }
  }

  function pickActiveSpeaker(state, voice) {
    if (voice === 'human') {
      const humans = state.staff.filter((u) => u.kind !== 'agent');
      if (humans.length === 0) return { sender: 'Alice', senderKind: 'human' };
      const pool = humans.length > 1 ? humans.filter((u) => u.name !== lastBarkSpeaker) : humans;
      const list = pool.length > 0 ? pool : humans;
      const pick = list[Math.floor(Math.random() * list.length)];
      return { sender: pick.name, senderKind: 'human' };
    }
    if (voice === 'agent') {
      const bots = state.staff.filter((u) => u.kind === 'agent');
      if (bots.length === 0) return null;
      const pool = bots.length > 1 ? bots.filter((u) => u.name !== lastBarkSpeaker) : bots;
      const list = pool.length > 0 ? pool : bots;
      const pick = list[Math.floor(Math.random() * list.length)];
      return { sender: pick.name, senderKind: 'agent' };
    }
    const pool = OFFICE_SPEAKERS.length > 1
      ? OFFICE_SPEAKERS.filter((name) => name !== lastBarkSpeaker)
      : OFFICE_SPEAKERS;
    const list = pool.length > 0 ? pool : OFFICE_SPEAKERS;
    const pick = list[Math.floor(Math.random() * list.length)];
    return { sender: pick, senderKind: 'exec' };
  }

  function emitSpeedChat(state, speed) {
    if (speed === 0) {
      pushUiChat(state, { sender: 'CEO', senderKind: 'exec', text: 'Holding the clock — stage your moves!', tone: 'info' });
    } else if (speed === 1) {
      pushUiChat(state, { sender: 'Ops', senderKind: 'exec', text: 'Cruising at 1× speed.', tone: 'info' });
    } else if (speed === 2) {
      const sp = pickActiveSpeaker(state, 'human');
      pushUiChat(state, { sender: sp.sender, senderKind: sp.senderKind, text: '2× Machine Speed! Hold onto your coffee.', tone: 'info' });
    }
  }

  function triggerIdleBark(state) {
    if (barks.length === 0) {
      idleChatSec = 0;
      return false;
    }
    const hasBots = state.staff.some((u) => u.kind === 'agent');
    let chosen = null;
    let chosenSpeaker = null;
    for (let attempt = 0; attempt < 2 && !chosen; attempt += 1) {
      if (barkDeck.length === 0) {
        barkDeck = shuffleArray(barks);
      }
      const tries = barkDeck.length;
      for (let i = 0; i < tries; i += 1) {
        const candidate = barkDeck.shift();
        if (!candidate) continue;
        if (candidate.voice === 'agent' && !hasBots) {
          barkDeck.push(candidate);
          continue;
        }
        const speaker = pickActiveSpeaker(state, candidate.voice);
        if (!speaker) {
          barkDeck.push(candidate);
          continue;
        }
        chosen = candidate;
        chosenSpeaker = speaker;
        break;
      }
      if (!chosen) {
        barkDeck = shuffleArray(barks);
      }
    }
    if (!chosen || !chosenSpeaker) {
      idleChatSec = 0;
      return false;
    }
    lastBarkSpeaker = chosenSpeaker.sender;
    pushUiChat(state, {
      sender: chosenSpeaker.sender,
      senderKind: chosenSpeaker.senderKind,
      text: chosen.text,
      tone: 'bark',
      isBark: true
    });
    return true;
  }

  function tickIdleBark(state, realDt, { crisisActive = false } = {}) {
    if (state.phase === 'running' && state.speed > 0 && !crisisActive) {
      idleChatSec += realDt;
      if (idleChatSec >= BARK_INTERVAL_SEC) {
        return triggerIdleBark(state);
      }
    }
    return false;
  }

  return {
    getFeed: () => chatFeed,
    syncEngineMemos,
    reset,
    stripInitialWelcome,
    pushUiChat,
    pushTutorialChat,
    pickActiveSpeaker,
    emitSpeedChat,
    tickIdleBark,
    clearTutorialChimeTimer
  };
}
