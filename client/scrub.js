// Angka bisa ditarik kiri/kanan seperti di Properties; klik biasa untuk mengetik
(() => {
  const root = document.getElementById("effectsContainer");

  // Kirim "change" paling sering tiap 150 ms agar Premiere ikut berubah saat digeser
  let lastSent = 0;
  const sendLive = (input, force) => {
    if (!force && Date.now() - lastSent < 150) return;
    lastSent = Date.now();
    input.dispatchEvent(new Event("change"));
  };

  root.addEventListener("input", (e) => {
    if (e.target.type === "range") sendLive(e.target, false);
  });

  root.addEventListener("mousedown", (e) => {
    const input = e.target;
    // Kotak yang sedang diketik dibiarkan, agar kursor teks tetap bisa dipindah
    if (input.type !== "number" || e.button !== 0 || document.activeElement === input) return;
    e.preventDefault();

    const start = Number(input.value) || 0;
    const startX = e.clientX;
    // Position memakai pecahan frame, jadi butuh langkah yang jauh lebih halus
    const isVector = Boolean(input.closest(".vec-group"));
    const base = isVector && Number(input.step) < 1 ? 0.001 : Number(input.step) || 1;
    let value = start;
    let lastX = startX;
    let moved = false;

    const onMove = (ev) => {
      if (!(ev.buttons & 1)) return onUp();
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      moved = true;
      const speed = ev.shiftKey ? 10 : ev.ctrlKey ? 0.1 : 1;
      value += (ev.clientX - lastX) * base * speed;
      lastX = ev.clientX;
      input.value = String(Math.round(value * 10000) / 10000);
      document.body.classList.add("scrubbing");
      sendLive(input, false);
    };
    const onUp = () => {
      window.removeEventListener("blur", onUp);
      editorPressed = false;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.classList.remove("scrubbing");
      if (moved) sendLive(input, true);
      else {
        input.focus();
        input.select();
      }
    };
    window.addEventListener("blur", onUp);
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  });

  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.type === "number") e.target.blur();
  });
})();
