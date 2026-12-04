// Mémos vocaux : on parle, c'est enregistré sur l'appareil (jamais envoyé), et rangé avec la fiche ou l'activité.
// Pas de transcription automatique : elle passerait par un serveur (Apple ou Google) — on garde le son tel quel,
// avec un titre facultatif tapé à la main.
import * as store from './store.js';
import * as model from './model.js';
import { h, toast } from './ui.js';

export const canRecord = () => typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia;
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * Bloc « mémos vocaux » d'un enregistrement (fiche de séance, activité du cahier journal…).
 * get() → liste actuelle [{ id, blobId, at, dur, label }] ; save(list) l'enregistre.
 */
export function memoBlock({ get, save, testid = 'memo' } = {}) {
  const box = h('div', { class: 'memo-block', 'data-testid': testid });
  let rec = null, recStream = null, chunks = [], t0 = 0, tick = 0;
  const list = () => (get() || []).filter(m => m && m.blobId);
  async function stopAndSave() {
    if (!rec) return; const r = rec; rec = null; clearInterval(tick);
    await new Promise(res => { r.onstop = res; r.stop(); });
    recStream?.getTracks().forEach(t => t.stop()); recStream = null;
    const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' }); chunks = [];
    if (blob.size < 200) { toast('Enregistrement trop court', { kind: 'error' }); draw(); return; }
    const blobId = await store.putBlob(blob);
    await save([...list(), { id: store.uid(), blobId, at: new Date().toISOString(), dur: Math.round((Date.now() - t0) / 1000), label: '' }]);
    toast('Mémo vocal enregistré'); draw();
  }
  async function start() {
    if (!canRecord()) { toast('Cet appareil ne permet pas d’enregistrer ici', { kind: 'error' }); return; }
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast('Micro refusé : autorisez-le dans les réglages du navigateur', { kind: 'error' }); return; }
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t));
    rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined); recStream = stream; chunks = [];
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    rec.start(); t0 = Date.now(); draw();
    tick = setInterval(() => { const el = box.querySelector('.memo-time'); if (el) el.textContent = fmt((Date.now() - t0) / 1000); if (Date.now() - t0 > 10 * 60 * 1000) stopAndSave(); }, 500);
  }
  function item(m) {
    const audio = h('audio', { controls: true, preload: 'none', class: 'memo-audio' });
    store.getBlob(m.blobId).then(b => { if (b) audio.src = URL.createObjectURL(b); });
    const label = h('input', { type: 'text', value: m.label || '', placeholder: 'Titre (facultatif) : de quoi parle ce mémo ?', 'aria-label': 'Titre du mémo', 'data-testid': 'memo-label',
      onchange: async (e) => { await save(list().map(x => x.id === m.id ? { ...x, label: e.target.value.trim() } : x)); } });
    return h('li', { class: 'memo-item', 'data-testid': 'memo-item' },
      h('div', { class: 'row wrap' }, h('span', { class: 'small muted' }, `${model.frShort(m.at.slice(0, 10))} · ${m.at.slice(11, 16).replace(':', ' h ')} · ${fmt(m.dur || 0)}`),
        h('button', { type: 'button', class: 'btn btn-link small', 'data-testid': 'memo-delete', onclick: async () => {
          const before = list(); await save(before.filter(x => x.id !== m.id)); draw();
          toast('Mémo supprimé', { action: 'Annuler', onAction: async () => { await save(before); draw(); } });
        } }, 'Supprimer')),
      audio, label);
  }
  function draw() {
    const l = list();
    box.replaceChildren(
      h('div', { class: 'row wrap' },
        rec ? h('button', { type: 'button', class: 'btn btn-primary memo-rec on', 'data-testid': 'memo-stop', onclick: stopAndSave }, '■ Arrêter ', h('span', { class: 'memo-time' }, '0:00'))
          : h('button', { type: 'button', class: 'btn memo-rec', 'data-testid': 'memo-start', disabled: !canRecord(), onclick: start }, '🎙️ Enregistrer un mémo vocal'),
        h('span', { class: 'small muted' }, canRecord() ? 'Enregistré sur cet appareil uniquement (jamais envoyé). 10 min au plus.' : 'L’enregistrement n’est pas possible sur cet appareil ou ce navigateur.')),
      l.length ? h('ul', { class: 'plain memo-list' }, l.map(item)) : null);
  }
  draw();
  return box;
}
