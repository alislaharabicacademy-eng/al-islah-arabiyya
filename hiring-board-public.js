/* Public careers section. Reads only the explicitly published document, never private drafts. */
import {initializeApp, getApps} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {getFirestore, doc, getDoc, getDocFromServer} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import {normalizeHiringBoard, criteriaLines, safeApplyLink, HIRING_PUBLIC_URL, copyHiringLink, shareHiringLink} from './hiring-board-utils.js';

const root = document.getElementById('careers');
const pageStatus = document.getElementById('hiringPageStatus');
const isStandalone = !!pageStatus;
function showStatus(message) { if (pageStatus) { pageStatus.textContent = message; pageStatus.hidden = false; } }
function showClosed() { showStatus('தற்போது வேலைவாய்ப்புகள் இல்லை. Please check back for new vacancies.'); }
function showUnavailable() { showStatus('Unable to load current vacancies. Please refresh and try again.'); }
function node(tag, className, value) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (value !== undefined && value !== null && String(value).trim()) el.textContent = value;
  return el;
}
async function renderHiring() {
  if (!root) return;
  root.hidden = true;
  try {
    const response = await fetch('./firebase-config.json', {cache: 'no-store'});
    if (!response.ok) { showUnavailable(); return; }
    const config = await response.json();
    if (!config.apiKey || !config.projectId || !config.appId) { showUnavailable(); return; }
    const app = getApps().find(item => item.name === 'academy-public-hiring') ||
      initializeApp(config, 'academy-public-hiring');
    const boardRef = doc(getFirestore(app), 'hiringBoard', 'current');
    const snap = await (isStandalone ? getDocFromServer(boardRef) : getDoc(boardRef));
    if (!snap.exists() || snap.data().visible !== true) { showClosed(); return; }
    const board = normalizeHiringBoard(snap.data());
    const vacancies = board.positions.filter(post => post.title && criteriaLines(post.criteria).length);
    if (!vacancies.length) { showClosed(); return; }
    const grid = document.getElementById('hiringPublicGrid');
    const heading = document.getElementById('hiringPublicHeading');
    const subtitle = document.getElementById('hiringPublicSubtitle');
    heading.textContent = board.heading;
    subtitle.textContent = board.subtitle;
    grid.replaceChildren();
    for (const post of vacancies) {
      const card = node('article', 'hiring-public-card');
      card.append(node('span', 'hiring-card-label', '✦ WE ARE HIRING'),
        node('h3', '', post.title));
      const chips = node('div', 'hiring-card-chips');
      chips.append(node('span', '', post.mode), node('span', '', post.type));
      if (post.openings) chips.append(node('span', '', 'Vacancies: ' + post.openings));
      card.append(chips);
      if (post.description) card.append(node('p', 'hiring-card-description', post.description));
      const elig = node('div', 'hiring-card-criteria');
      elig.append(node('h4', '', 'Eligibility Criteria'));
      const list = node('ol', '');
      for (const item of criteriaLines(post.criteria)) list.append(node('li', '', item));
      elig.append(list); card.append(elig);
      if (post.deadline) card.append(node('p', 'hiring-card-deadline', 'Last date to apply: ' + post.deadline));
      if (post.instructions) card.append(node('p', 'hiring-card-instructions', post.instructions));
      const link = safeApplyLink(post.applyLink);
      if (link) {
        const action = node('a', 'hiring-apply', 'Apply / Contact →');
        action.href = link;
        action.target = '_blank';
        action.rel = 'noopener noreferrer';
        card.append(action);
      }
      grid.append(card);
    }
    // Sharing always uses the standalone public URL, even from the homepage.
    const shareBar = node('div', 'hiring-share-actions');
    shareBar.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin:16px 0 24px';
    const shareStatus = node('p', 'hiring-share-status');
    shareStatus.setAttribute('role', 'status');
    shareStatus.setAttribute('aria-live', 'polite');
    shareStatus.style.cssText = 'text-align:center;font-size:13px;margin:0 0 12px';
    if (!isStandalone) {
      const open = node('a', 'hiring-apply', 'View & Share Job Details');
      open.href = HIRING_PUBLIC_URL;
      shareBar.append(open);
    }
    for (const [label, handler] of [
      ['Share Link', shareHiringLink], ['Copy Status Link', copyHiringLink]
    ]) {
      const button = node('button', 'hiring-apply', label);
      button.type = 'button';
      button.style.cursor = 'pointer';
      button.addEventListener('click', async () => {
        try {
          const result = await handler();
          shareStatus.textContent = result === 'cancelled' ? 'Share cancelled.' :
            result === 'shared' ? 'You can also copy the link for WhatsApp Status.' :
            'Link copied. Paste it into WhatsApp Status.';
        } catch (_) {
          shareStatus.replaceChildren(document.createTextNode('Copy this link manually: '));
          const fallback = node('a', '', HIRING_PUBLIC_URL);
          fallback.href = HIRING_PUBLIC_URL;
          shareStatus.append(fallback);
        }
      });
      shareBar.append(button);
    }
    subtitle.after(shareBar, shareStatus);
    if (pageStatus) pageStatus.hidden = true;
    root.hidden = false;
    document.querySelectorAll('[data-careers-nav]').forEach(link => { link.hidden = false; });
  } catch (error) {
    showUnavailable();
    console.warn('Published hiring board unavailable. Hidden until it can be verified.', error);
  }
}
renderHiring();
