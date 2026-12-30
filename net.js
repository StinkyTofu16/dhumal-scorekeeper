// Passes messages between phones through public MQTT relays. There is no server of our own.
// Every message between the host and a player is encrypted for those two only.
(root => {
  // Some networks only allow the normal web port, 443, so the list includes one relay that uses it.
  const RELAYS = root.DHUMAL_RELAYS || ['wss://mqtt.eclipseprojects.io:443/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');

  // A small MQTT 3.1.1 client: subscribe and publish at QoS 0, and reconnect.
  class Relay {
    constructor(url, topics, onmsg, onstate) { Object.assign(this, { url, topics, onmsg, onstate, up: false, wait: 1000, buf: new Uint8Array(0) }); this.open(); }
    str(s) { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
    send(type, body) {
      let n = body.length; const len = [];
      do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; len.push(b); } while (n);
      try { this.ws.send(new Uint8Array([type, ...len, ...body])); } catch { }
    }
    open() {
      if (this.dead) return;
      let ws; this.buf = new Uint8Array(0);
      try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch { return this.retry(); }
      ws.binaryType = 'arraybuffer';
      const lost = () => { clearTimeout(slow); if (this.ws !== ws) return; clearInterval(this.beat); this.ws = null; this.up = false; try { ws.close(); } catch { } this.onstate(); this.retry(); };
      const slow = setTimeout(lost, 9000); // iPhones can leave a connection hanging without reporting it
      ws.onopen = () => this.send(0x10, [...this.str('MQTT'), 4, 2, 0, 60, ...this.str('dh' + hex(8))]);
      ws.onmessage = e => {
        this.heard = Date.now();
        const a = new Uint8Array(this.buf.length + e.data.byteLength); a.set(this.buf); a.set(new Uint8Array(e.data), this.buf.length); this.buf = a;
        for (;;) {
          let n = 0, m = 1, i = 1, b;
          do { if (i >= this.buf.length || i > 4) return; b = this.buf[i++]; n += (b & 127) * m; m *= 128; } while (b & 128);
          if (this.buf.length < i + n) return;
          const type = this.buf[0] >> 4, p = this.buf.slice(i, i + n); this.buf = this.buf.slice(i + n);
          if (type === 2) {
            if (p[1]) return lost();
            clearTimeout(slow); this.wait = 1000; this.up = true;
            this.send(0x82, [0, 1, ...this.topics.flatMap(t => [...this.str(t), 0])]);
            clearInterval(this.beat);
            this.beat = setInterval(() => Date.now() - this.heard > 50000 ? lost() : this.send(0xc0, []), 20000);
            this.onstate();
          } else if (type === 3) { const l = p[0] << 8 | p[1]; this.onmsg(td.decode(p.slice(2, 2 + l)), td.decode(p.slice(2 + l))); }
        }
      };
      ws.onclose = lost;
    }
    retry() { if (this.dead) return; clearTimeout(this.again); this.again = setTimeout(() => this.open(), this.wait); this.wait = Math.min(this.wait * 1.7, 10000); }
    wake() { if (this.dead || this.up && Date.now() - this.heard < 25000) return; clearTimeout(this.again); this.wait = 1000; clearInterval(this.beat); const old = this.ws; this.up = false; this.open(); try { old?.close(); } catch { } }
    pub(topic, text) { if (this.up) this.send(0x30, [...this.str(topic), ...te.encode(text)]); }
    end() { this.dead = true; clearTimeout(this.again); clearInterval(this.beat); const old = this.ws; this.ws = null; this.up = false; try { old?.close(); } catch { } }
  }

  const keys = () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  const pubOf = async k => b64(await crypto.subtle.exportKey('raw', k.publicKey));
  const pair = async (k, pub) => crypto.subtle.deriveKey({ name: 'ECDH', public: await crypto.subtle.importKey('raw', un64(pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, k.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const seal = async (key, o) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(o)))); };
  const unseal = async (key, s) => { const [iv, d] = s.split('.'); return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(iv) }, key, un64(d)))); };
  const mailbox = async pub => [...new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(pub)))].slice(0, 10).map(x => x.toString(16).padStart(2, '0')).join('');

  // Both relays carry every message, so either can fail. Repeats are dropped here.
  const link = (topics, onmsg, onstate) => {
    const seen = new Set();
    const rs = RELAYS.map(u => new Relay(u, topics, (t, s) => {
      if (s.length > 60000 || seen.has(s)) return;
      seen.add(s); if (seen.size > 400) seen.delete(seen.values().next().value);
      onmsg(t, s);
    }, () => onstate(rs.some(r => r.up))));
    return { pub: (t, s) => rs.forEach(r => r.pub(t, s)), wake: () => rs.forEach(r => r.wake()), end: () => rs.forEach(r => r.end()), get up() { return rs.some(r => r.up); } };
  };
  const base = code => 'dhumal-sk1/' + code;

  // Host side. on.msg(from, message), where from is the player's public key.
  const host = async (code, on) => {
    const k = await keys(), pub = await pubOf(k), peers = new Map();
    const peer = p => { if (!peers.has(p)) peers.set(p, Promise.all([pair(k, p), mailbox(p)])); return peers.get(p); };
    const l = link([base(code) + '/h'], async (t, s) => {
      try { const { p, b } = JSON.parse(s); const [key] = await peer(p); on.msg(p, await unseal(key, b)); } catch { }
    }, on.state);
    const beacon = () => l.pub(base(code) + '/b', JSON.stringify({ pub, n: hex(4) }));
    const timer = setInterval(beacon, 3000);
    return {
      async send(p, o) { try { const [key, box] = await peer(p); l.pub(base(code) + '/g/' + box, await seal(key, o)); } catch { } },
      wake() { l.wake(); beacon(); }, end() { clearInterval(timer); l.end(); }, get up() { return l.up; }
    };
  };
  // Player side. on.found() fires when the host is first heard, or comes back with a new key.
  const guest = async (code, on) => {
    const k = await keys(), pub = await pubOf(k), box = await mailbox(pub);
    let key = null, hp = null;
    const l = link([base(code) + '/b', base(code) + '/g/' + box], async (t, s) => {
      try {
        if (t.endsWith('/b')) { const h = JSON.parse(s).pub; if (h !== hp) { const nk = await pair(k, h); hp = h; key = nk; on.found(); } on.alive(); }
        else on.msg(await unseal(key, s));
      } catch { }
    }, on.state);
    return { async send(o) { if (key) l.pub(base(code) + '/h', JSON.stringify({ p: pub, b: await seal(key, o) })); }, wake: () => l.wake(), end: () => l.end(), get up() { return l.up; } };
  };
  root.DhumalNet = { host, guest, hex };
})(globalThis);
