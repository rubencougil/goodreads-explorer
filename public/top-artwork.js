(() => {
  const GOLD = '#d9bc83';
  const WHITE = '#f6f1e8';

  function lines(ctx, text, x, y, width, fontSize, maxLines, color = WHITE) {
    ctx.fillStyle = color;
    ctx.font = `500 ${fontSize}px "Avenir Next", "Segoe UI", sans-serif`;
    const characters = Array.from(text);
    for (let line = 0; line < maxLines && characters.length; line++) {
      let output = '';
      while (characters.length && ctx.measureText(output + characters[0]).width <= width) {
        output += characters.shift();
      }
      if (characters.length && line === maxLines - 1) {
        while (output && ctx.measureText(`${output}…`).width > width) output = Array.from(output).slice(0, -1).join('');
        output += '…';
      } else if (characters.length && output.includes(' ') && characters[0] !== ' ') {
        const split = output.lastIndexOf(' ');
        characters.unshift(...Array.from(output.slice(split + 1)));
        output = output.slice(0, split);
      }
      while (characters[0] === ' ') characters.shift();
      ctx.fillText(output, x, y + line * fontSize * 1.3);
    }
  }

  function openBook(ctx, x, y, width) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(width / 112, width / 112);
    ctx.shadowColor = '#00000066';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#725238';
    ctx.strokeStyle = '#d9bc8399';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(4, 17);
    ctx.quadraticCurveTo(32, 11, 56, 28);
    ctx.quadraticCurveTo(80, 11, 108, 17);
    ctx.lineTo(108, 97);
    ctx.quadraticCurveTo(80, 91, 56, 106);
    ctx.quadraticCurveTo(32, 91, 4, 97);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const pages = ctx.createLinearGradient(10, 0, 102, 0);
    pages.addColorStop(0, '#f7eedc');
    pages.addColorStop(0.47, '#d6c5a5');
    pages.addColorStop(0.52, '#fff8e9');
    pages.addColorStop(1, '#e4d5ba');
    ctx.fillStyle = pages;
    ctx.beginPath();
    ctx.moveTo(10, 13);
    ctx.quadraticCurveTo(32, 10, 56, 25);
    ctx.quadraticCurveTo(80, 10, 102, 13);
    ctx.lineTo(102, 89);
    ctx.quadraticCurveTo(80, 87, 56, 101);
    ctx.quadraticCurveTo(32, 87, 10, 89);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8c735a88';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(56, 26);
    ctx.lineTo(56, 98);
    for (const offset of [0, 14, 28, 42]) {
      ctx.moveTo(19, 34 + offset);
      ctx.quadraticCurveTo(33, 35 + offset, 47, 42 + offset);
      ctx.moveTo(65, 42 + offset);
      ctx.quadraticCurveTo(79, 35 + offset, 93, 34 + offset);
    }
    ctx.stroke();
    ctx.fillStyle = '#567b68';
    ctx.beginPath();
    ctx.moveTo(82, 13);
    ctx.lineTo(94, 12);
    ctx.lineTo(94, 49);
    ctx.lineTo(88, 44);
    ctx.lineTo(82, 51);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function cover(ctx, image, x, y, width, height, selected) {
    ctx.save();
    ctx.shadowColor = '#00000066';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#3a3027';
    ctx.fillRect(x, y, width, height);
    ctx.restore();
    if (image) {
      const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
      const dw = image.naturalWidth * scale;
      const dh = image.naturalHeight * scale;
      ctx.drawImage(image, x + (width - dw) / 2, y + (height - dh) / 2, dw, dh);
    } else {
      ctx.save();
      ctx.globalAlpha = 0.3;
      openBook(ctx, x + width * 0.3, y + height * 0.3, width * 0.4);
      ctx.restore();
      lines(ctx, selected ? 'SIN PORTADA' : 'TU PRÓXIMA LECTURA', x + 12, y + height * 0.7, width - 24, 14, 2, '#c2b6a4');
    }
    ctx.strokeStyle = '#ead3a855';
    ctx.strokeRect(x, y, width, height);
  }

  function filigree(ctx, x, y, scaleX, scaleY) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scaleX, scaleY);
    const gold = ctx.createLinearGradient(0, 0, 360, 460);
    gold.addColorStop(0, '#e8c47e15');
    gold.addColorStop(0.45, '#e8c47e40');
    gold.addColorStop(1, '#e8c47e08');
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(12, 10);
    ctx.bezierCurveTo(160, 20, 20, 180, 158, 230);
    ctx.bezierCurveTo(264, 268, 292, 170, 218, 156);
    ctx.bezierCurveTo(162, 145, 164, 222, 230, 252);
    ctx.bezierCurveTo(326, 300, 234, 390, 350, 448);
    ctx.moveTo(12, 10);
    ctx.bezierCurveTo(100, 75, 20, 210, 140, 270);
    ctx.bezierCurveTo(208, 304, 230, 358, 216, 420);
    ctx.stroke();
    for (const [leafX, leafY, angle] of [[74, 106, -0.5], [108, 200, 0.4], [273, 310, -0.3], [220, 378, 0.7]]) {
      ctx.save();
      ctx.translate(leafX, leafY);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-40, -10, -48, -44, -30, -66);
      ctx.bezierCurveTo(-6, -50, 8, -24, 0, 0);
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(34, 2, 58, -18, 54, -44);
      ctx.bezierCurveTo(22, -42, 4, -22, 0, 0);
      ctx.stroke();
      ctx.restore();
    }
    for (const [lightX, lightY] of [[92, 75], [235, 246], [302, 388]]) {
      const glow = ctx.createRadialGradient(lightX, lightY, 0, lightX, lightY, 80);
      glow.addColorStop(0, '#e9b65b20');
      glow.addColorStop(1, '#e9b65b00');
      ctx.fillStyle = glow;
      ctx.fillRect(lightX - 80, lightY - 80, 160, 160);
      ctx.strokeStyle = '#f3d9a06b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lightX - 5, lightY);
      ctx.lineTo(lightX + 5, lightY);
      ctx.moveTo(lightX, lightY - 5);
      ctx.lineTo(lightX, lightY + 5);
      ctx.stroke();
      ctx.strokeStyle = gold;
    }
    ctx.restore();
  }

  function draw(canvas, { format, size, year, author, books, images }) {
    const story = format === 'story';
    canvas.width = story ? 1080 : 1600;
    canvas.height = story ? 1920 : 1000;
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, '#3d2c20');
    background.addColorStop(0.55, '#231d18');
    background.addColorStop(1, '#4a3524');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    for (const [x, y, radius, color] of [
      [width * 0.9, height * 0.06, width * 0.75, '#d8a45638'],
      [width * 0.05, height * 0.8, width * 0.7, '#54796626']
    ]) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, '#00000000');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }
    const ornamentScale = story ? 1 : 0.8;
    filigree(ctx, width - 48, 48, -ornamentScale, ornamentScale);
    filigree(ctx, 48, height - 48, ornamentScale, -ornamentScale);
    ctx.strokeStyle = '#d9bc831c';
    ctx.lineWidth = 1;
    ctx.strokeRect(36, 36, width - 72, height - 72);
    for (const radius of [160, 190, 220]) {
      ctx.beginPath();
      ctx.arc(width - 50, 45, radius, Math.PI * 0.1, Math.PI * 0.95);
      ctx.stroke();
    }
    const margin = story ? 76 : 80;
    const headerY = story ? 195 : 90;
    const titleY = headerY + (story ? 112 : 90);
    const iconWidth = story ? 104 : 84;
    ctx.fillStyle = WHITE;
    ctx.font = `400 ${story ? 108 : 82}px Georgia, serif`;
    ctx.fillText(`Top ${size}`, margin + iconWidth + 26, titleY);
    openBook(ctx, margin, titleY - (story ? 98 : 79), iconWidth);
    ctx.fillStyle = GOLD;
    ctx.textAlign = 'right';
    ctx.fillText(year || '—', width - margin, titleY);
    ctx.textAlign = 'left';
    lines(ctx, 'Mis mejores lecturas del año', margin, headerY + (story ? 172 : 137), width - margin * 2, 25, 1, '#c6bbac');
    const accent = ctx.createLinearGradient(margin, 0, width - margin, 0);
    accent.addColorStop(0, '#e8c47e');
    accent.addColorStop(0.35, '#d9bc8355');
    accent.addColorStop(1, '#d9bc8300');
    ctx.fillStyle = accent;
    ctx.fillRect(margin, headerY + (story ? 210 : 170), width - margin * 2, 2);

    for (let index = 0; index < size; index++) {
      const book = books[index];
      let x, y, cw, ch, tx, ty, tw, font;
      if (story) {
        const twoColumns = size === 10;
        x = margin + (twoColumns ? index % 2 * 480 : 0);
        y = 450 + (twoColumns ? Math.floor(index / 2) : index) * 248;
        cw = twoColumns ? 138 : 158;
        ch = twoColumns ? 207 : 224;
        tx = x + cw + 24;
        ty = y + 40;
        tw = twoColumns ? 270 : 640;
        font = twoColumns ? 25 : 34;
      } else {
        const twoRows = size === 10;
        x = margin + index % 5 * 288;
        y = 300 + Math.floor(index / 5) * 280;
        cw = twoRows ? 132 : 248;
        ch = twoRows ? 198 : 360;
        tx = twoRows ? x + 148 : x;
        ty = twoRows ? y + 32 : y + 405;
        tw = twoRows ? 132 : 264;
        font = twoRows ? 22 : 28;
      }
      cover(ctx, book ? images.get(book.key) : null, x, y, cw, ch, Boolean(book));
      const rankSize = story ? 28 : 23;
      ctx.fillStyle = index === 0 ? GOLD : '#d9bc831a';
      ctx.beginPath();
      ctx.roundRect(tx - 4, ty - rankSize - 7, story ? 66 : 58, rankSize + 20, 7);
      ctx.fill();
      lines(ctx, String(index + 1).padStart(2, '0'), tx + 8, ty, tw, rankSize, 1, index === 0 ? '#33261b' : GOLD);
      lines(ctx, book?.title || 'Tu próxima favorita', tx, ty + (story ? 52 : 38), tw, font,
        story ? 3 : size === 10 ? 4 : 2, book ? WHITE : '#b0a594');
      if (book?.author) {
        const authorY = ty + (story ? (size === 10 ? 153 : 174) : (size === 10 ? 176 : 112));
        lines(ctx, book.author, tx, authorY, tw, story ? 21 : 18, !story && size === 10 ? 2 : 1, '#c6bbac');
      }
    }
    const footerY = story ? 1744 : 918;
    ctx.strokeStyle = '#d9bc8344';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(margin, footerY - 38);
    ctx.lineTo(width - margin, footerY - 38);
    ctx.stroke();
    lines(ctx, author || 'Una selección personal', margin, footerY, width - margin * 2 - 280, 24, 1, GOLD);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#b8ac9c';
    ctx.font = '20px "Avenir Next", "Segoe UI", sans-serif';
    ctx.fillText('GR EXPLORER', width - margin, footerY);
  }

  window.topArtwork = { draw };
})();
