// Audio recording synced to handwriting (like Notability's replay).
import { db, uid } from './db.js';

export class Recorder {
  constructor() { this.mr = null; this.chunks = []; this.start = 0; this.stream = null; }
  get active() { return !!this.mr && this.mr.state === 'recording'; }

  async begin() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
    const mimeType = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    this.mr = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    this.mr.ondataavailable = e => e.data.size && this.chunks.push(e.data);
    this.mr.start(1000);
    this.start = Date.now();
  }

  async finish(notebookId) {
    if (!this.mr) return null;
    const mr = this.mr;
    const stopped = new Promise(res => (mr.onstop = res));
    mr.stop();
    await stopped;
    this.stream.getTracks().forEach(t => t.stop());
    const blob = new Blob(this.chunks, { type: mr.mimeType || 'audio/mp4' });
    const rec = { id: uid(), notebookId, created: this.start, duration: Date.now() - this.start, blob, mime: blob.type, name: new Date(this.start).toLocaleString() };
    this.mr = null; this.chunks = [];
    await db.put('audio', rec);
    return rec;
  }
}

export function fmtTime(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
