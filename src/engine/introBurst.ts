const turn = Math.PI * 2;

// The wheel rotates under a fixed tachometer. Only the outer arc represents load progress.
export function createIntroBurst(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const spoke = new Path2D("M-9 -15 L-15 -63 L-4 -65 L2 -32 L9 -64 L15 -62 L9 -15Z");
  function circle(r: number, color: string, stroke = 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, turn);
    if (stroke) {
      ctx.strokeStyle = color;
      ctx.lineWidth = stroke;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  function tire(rotation: number, percent: number) {
    circle(116, "#302d3a", 3);
    ctx.beginPath();
    ctx.arc(0, 0, 116, -Math.PI / 2, -Math.PI / 2 + turn * percent / 100);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#c2a1ff";
    ctx.stroke();
    ctx.save();
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 5 ? "#514e5f" : "#e1dcee";
      ctx.fillRect(-0.8, -128, 1.6, i % 5 ? 3 : 7);
      ctx.rotate(turn / 60);
    }
    ctx.rotate(rotation);
    circle(100, "#211f29");
    circle(91, "#393641", 1.6);
    circle(74, "#15141a", 5);
    for (let i = 0; i < 48; i++) {
      ctx.save();
      ctx.translate(0, -97);
      ctx.rotate(-0.34);
      ctx.fillStyle = "#45414e";
      ctx.fillRect(-4, -5, 8, 8);
      ctx.restore();
      ctx.rotate(turn / 48);
    }
    ctx.font = "italic 900 12px Arial";
    ctx.textAlign = "center";
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = "#f3f0ea";
      ctx.fillText("PRN", 0, -78);
      ctx.fillStyle = "#ff7545";
      ctx.fillRect(78, -5, 10, 10);
      ctx.rotate(Math.PI);
    }
    circle(68, "#c6affb");
    circle(63, "#17151e");
    circle(52, "#514b62");
    circle(46, "#817990", 2);
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = "#262132";
      ctx.fillRect(-1.6, -43, 3.2, 5);
      ctx.rotate(turn / 24);
    }
    ctx.save();
    ctx.rotate(-rotation);
    ctx.fillStyle = "#ff7039";
    ctx.beginPath();
    ctx.roundRect(35, -24, 18, 48, 6);
    ctx.fill();
    ctx.restore();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = "#bda0fa";
      ctx.fill(spoke);
      ctx.rotate(turn / 6);
    }
    circle(23, "#d7c5ff");
    circle(19, "#9376d1");
    circle(10, "#231f30");
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = "#24212f";
      ctx.fillRect(-2, -16, 4, 4);
      ctx.rotate(turn / 6);
    }
    ctx.restore();
  }

  return (percent: number, rotation: number, burst: number) => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio, 1.5);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, w * dpr / 2, h * dpr / 2);
    ctx.fillStyle = "#0b0b0e";
    ctx.fillRect(-w / 2, -h / 2, w, h);
    const scale = Math.min(w / 400, h / 570, 1.25);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(0, -39);
    tire(rotation + burst * 5, percent);
    ctx.fillStyle = "#faf8ff";
    ctx.font = "italic 900 44px Arial";
    ctx.textAlign = "center";
    ctx.fillText(percent + "%", 0, 192);
    ctx.fillStyle = "#bcb7ca";
    ctx.font = "bold 11px monospace";
    ctx.letterSpacing = "2.5px";
    ctx.fillText(percent === 100 ? "READY" : "LOADING ISLAND", 0, 219);
    ctx.restore();

    // Offset slats fan out like tire tread, opening a transparent window onto the truck.
    if (!burst) return;
    ctx.rotate(-0.23);
    const reach = Math.hypot(w, h);
    const pitch = Math.max(26, 48 * scale);
    for (const [i, color] of ["#ff7039", "#b999ff", "#16141e"].entries()) {
      ctx.fillStyle = color;
      if (i === 2) ctx.globalCompositeOperation = "destination-out";
      for (let j = -Math.ceil(reach / pitch); j <= reach / pitch; j++) {
        const y = j * pitch;
        const distance = (burst - i * 0.12) * reach * 1.25 - Math.abs(y) * 0.6;
        if (distance <= 0) continue;
        const span = distance * (j % 2 ? 1 : 0.92);
        ctx.fillRect(-span, y - 1, span * 2, pitch + 2);
      }
    }
    ctx.globalCompositeOperation = "source-over";
  };
}
