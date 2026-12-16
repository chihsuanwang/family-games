/**
 * ============================================================================
 * 👑 共用小公主角色繪製模組 (princess-models.js)
 * 供 princess.html（公主禮儀學院）與 salon.html（小公主魔法變身沙龍）共同引用
 * - renderBuiltInModelCanvas('peach' | 'lavender', style): 繪製 600x720 內建公主立繪
 * - drawPrincessPoseDemo(ctx, w, h, modelId, pose, now): 依 PRINCESS_POSES.guide 繪製動作示範小公主
 * ============================================================================
 */

export const PRINCESS_MODEL_CW = 600;
export const PRINCESS_MODEL_CH = 720;

export const PRINCESS_MODELS = {
  peach: {
    id: 'peach',
    name: '桃桃小公主',
    shortName: '桃桃',
    emoji: '🌸',
    desc: '甜美暖粉風格',
    imgSrc: 'assets/salon/model_peach.png',
    skinHi: '#fff1e6',
    skinMid: '#fcd8c4',
    skinEdge: '#eab094',
    dressLight: '#fce7f3',
    dressMid: '#f472b6',
    dressDark: '#db2777',
    accent: '#fde047',
    eyeCol: '#78350f'
  },
  lavender: {
    id: 'lavender',
    name: '紫藤小公主',
    shortName: '紫藤',
    emoji: '🦋',
    desc: '夢幻星光風格',
    imgSrc: 'assets/salon/model_lavender.png',
    skinHi: '#fff4ee',
    skinMid: '#fde2d4',
    skinEdge: '#f0bba5',
    dressLight: '#f3e8ff',
    dressMid: '#c084fc',
    dressDark: '#7e22ce',
    accent: '#bae6fd',
    eyeCol: '#7c3aed'
  }
};

const spriteCache = {
  peach: null,
  lavender: null
};
const readyListeners = new Set();

function ensureSpritesInitialized() {
  if (typeof Image === 'undefined') return;
  if (spriteCache.peach && spriteCache.lavender) return;
  ['peach', 'lavender'].forEach((id) => {
    const img = new Image();
    img.onload = () => {
      readyListeners.forEach((cb) => {
        try { cb(id); } catch (_) {}
      });
    };
    img.src = PRINCESS_MODELS[id].imgSrc;
    spriteCache[id] = img;
  });
}

export function isPrincessSpriteReady(modelId) {
  ensureSpritesInitialized();
  const img = spriteCache[modelId === 'lavender' ? 'lavender' : 'peach'];
  return !!(img && img.complete && img.naturalWidth > 0);
}

export function onPrincessSpritesReady(cb) {
  ensureSpritesInitialized();
  if (typeof cb === 'function') readyListeners.add(cb);
  if (isPrincessSpriteReady('peach') || isPrincessSpriteReady('lavender')) {
    try { cb('ready'); } catch (_) {}
  }
  return () => readyListeners.delete(cb);
}

/**
 * 繪製 600x720 內建可愛小公主（'peach' 桃桃小公主 / 'lavender' 紫藤小公主）
 * 優先使用迪士尼厚塗透明 PNG，載入前以繪本向量立繪無縫備援。
 */
export function renderBuiltInModelCanvas(modelId = 'peach', style = 'storybook') {
  ensureSpritesInitialized();
  const key = modelId === 'lavender' ? 'lavender' : 'peach';
  const CW = PRINCESS_MODEL_CW;
  const CH = PRINCESS_MODEL_CH;

  const off = document.createElement('canvas');
  off.width = CW;
  off.height = CH;
  const g = off.getContext('2d');
  const sprite = spriteCache[key];

  if (sprite && sprite.complete && sprite.naturalWidth > 0) {
    const filterMap = {
      storybook: 'none',
      pastel: 'brightness(1.06) saturate(1.08) contrast(0.96)',
      anime: 'contrast(1.08) saturate(1.16) brightness(1.02)'
    };
    g.filter = filterMap[style] || 'none';
    g.drawImage(sprite, 0, 0, CW, CH);
    g.filter = 'none';
    return off;
  }

  // 靈圖載入前的極短暫柔和繪本備援
  const cfg = PRINCESS_MODELS[key];
  const isLav = key === 'lavender';
  const skinHi = cfg.skinHi;
  const skinMid = cfg.skinMid;
  const skinEdge = cfg.skinEdge;
  const eyeCol = cfg.eyeCol;

  // Soft neck & shoulders
  const neckGrad = g.createLinearGradient(0, 480, 0, 680);
  neckGrad.addColorStop(0, skinEdge);
  neckGrad.addColorStop(0.25, skinMid);
  neckGrad.addColorStop(1, skinHi);
  g.fillStyle = neckGrad;
  g.beginPath();
  g.roundRect(262, 476, 76, 95, 28);
  g.fill();
  g.strokeStyle = '#8b6858';
  g.lineWidth = 3;
  g.stroke();

  // Default cute pastel blouse
  const topGrad = g.createLinearGradient(140, 540, 460, 720);
  topGrad.addColorStop(0, isLav ? '#e9d5ff' : '#fbcfe8');
  topGrad.addColorStop(1, isLav ? '#c084fc' : '#f472b6');
  g.fillStyle = topGrad;
  g.beginPath();
  g.moveTo(118, 720);
  g.quadraticCurveTo(132, 576, 260, 546);
  g.quadraticCurveTo(300, 568, 340, 546);
  g.quadraticCurveTo(468, 576, 482, 720);
  g.closePath();
  g.fill();
  g.strokeStyle = '#6b5344';
  g.lineWidth = 3.5;
  g.stroke();

  // Cute lace collar
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(248, 550);
  g.quadraticCurveTo(275, 586, 300, 574);
  g.quadraticCurveTo(325, 586, 352, 550);
  g.quadraticCurveTo(300, 565, 248, 550);
  g.fill();

  // Cute ears
  [182, 418].forEach((ex) => {
    g.fillStyle = skinMid;
    g.beginPath();
    g.ellipse(ex, 368, 22, 30, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#8b6858';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#f8c4b4';
    g.beginPath();
    g.ellipse(ex, 370, 10, 15, 0, 0, Math.PI * 2);
    g.fill();
  });

  // Soft storybook face oval
  const faceGrad = g.createRadialGradient(285, 330, 30, 300, 370, 155);
  faceGrad.addColorStop(0, skinHi);
  faceGrad.addColorStop(0.75, skinMid);
  faceGrad.addColorStop(1, skinEdge);
  g.fillStyle = faceGrad;
  g.beginPath();
  g.ellipse(300, 364, 118, 138, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = style === 'anime' ? '#6b4c3e' : '#9c7866';
  g.lineWidth = style === 'anime' ? 3.5 : 2.8;
  g.stroke();

  // Natural soft rosy cheeks
  [224, 376].forEach((cx) => {
    const cg = g.createRadialGradient(cx, 394, 4, cx, 394, 32);
    cg.addColorStop(0, 'rgba(251, 146, 168, 0.34)');
    cg.addColorStop(1, 'rgba(251, 146, 168, 0)');
    g.fillStyle = cg;
    g.beginPath();
    g.arc(cx, 394, 32, 0, Math.PI * 2);
    g.fill();
  });

  // Gentle eyebrows
  g.strokeStyle = '#7c5643';
  g.lineWidth = 4.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(222, 294);
  g.quadraticCurveTo(246, 282, 270, 292);
  g.stroke();
  g.beginPath();
  g.moveTo(330, 292);
  g.quadraticCurveTo(354, 282, 378, 294);
  g.stroke();

  // Big expressive sparkling storybook eyes
  [245, 355].forEach((ex, idx) => {
    const dir = idx === 0 ? -1 : 1;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(ex, 336, 24, 21, 0, 0, Math.PI * 2);
    g.fill();

    const ig = g.createRadialGradient(ex, 338, 3, ex, 336, 17);
    ig.addColorStop(0, '#1f1629');
    ig.addColorStop(0.55, eyeCol);
    ig.addColorStop(1, isLav ? '#c084fc' : '#b45309');
    g.fillStyle = ig;
    g.beginPath();
    g.arc(ex, 337, 15.5, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#181020';
    g.beginPath();
    g.arc(ex, 337, 8, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(ex - 5, 330, 5.2, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(ex + 6, 343, 2.6, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = '#4a3028';
    g.lineWidth = 4.5;
    g.beginPath();
    g.arc(ex, 340, 24, Math.PI * 1.12, Math.PI * 1.88);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(ex + dir * 21, 326);
    g.lineTo(ex + dir * 27, 320);
    g.stroke();
  });

  // Tiny cute button nose
  g.strokeStyle = '#c48d76';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(300, 386, 6, 0.2 * Math.PI, 0.8 * Math.PI);
  g.stroke();

  // Sweet natural smile
  g.fillStyle = '#f29ea6';
  g.beginPath();
  g.moveTo(268, 443);
  g.quadraticCurveTo(285, 434, 300, 439);
  g.quadraticCurveTo(315, 434, 332, 443);
  g.quadraticCurveTo(300, 463, 268, 443);
  g.fill();
  g.strokeStyle = '#b4626c';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(268, 443);
  g.quadraticCurveTo(300, 456, 332, 443);
  g.stroke();

  if (style === 'pastel') {
    g.fillStyle = 'rgba(255, 228, 242, 0.16)';
    g.fillRect(0, 0, CW, CH);
  } else if (style === 'anime') {
    g.fillStyle = 'rgba(224, 242, 254, 0.10)';
    g.fillRect(0, 0, CW, CH);
  }
  return off;
}

/**
 * 將內建小公主立繪縮圖繪製到卡片預覽畫布上
 */
export function drawPrincessAvatarToCanvas(targetCanvas, modelId = 'peach') {
  if (!targetCanvas) return;
  const g = targetCanvas.getContext('2d');
  const w = targetCanvas.width;
  const h = targetCanvas.height;
  const cfg = PRINCESS_MODELS[modelId === 'lavender' ? 'lavender' : 'peach'];

  g.clearRect(0, 0, w, h);
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, cfg.dressLight);
  bg.addColorStop(1, '#fffdf8');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  const src = renderBuiltInModelCanvas(modelId, 'storybook');
  // 聚焦臉部與上半身，讓頭像卡片更飽滿可愛
  g.drawImage(src, 42, 36, PRINCESS_MODEL_CW - 84, PRINCESS_MODEL_CH - 96, 0, 0, w, h);
}

/**
 * 在角落示範卡繪製選好的小公主照著 pose.guide 擺動作（供小孩跟著做）
 */
export function drawPrincessPoseDemo(g, w, h, modelId = 'peach', pose = null, now = 0) {
  const key = modelId === 'lavender' ? 'lavender' : 'peach';
  const cfg = PRINCESS_MODELS[key];

  g.clearRect(0, 0, w, h);

  // 柔和繪本暖粉/紫藤背景
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, cfg.dressLight);
  bg.addColorStop(0.6, '#fffdf8');
  bg.addColorStop(1, '#fef3c7');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // 淡淡魔法光圈
  const halo = g.createRadialGradient(w * 0.5, h * 0.45, 10, w * 0.5, h * 0.45, w * 0.46);
  halo.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, w, h);

  const isCurtsy = pose && pose.id === 'curtsy';
  const dip = isCurtsy ? (0.5 + 0.5 * Math.sin(now * 0.0045)) * 12 : Math.sin(now * 0.003) * 2.5;

  const ax = w * 0.5;
  const sw = w * 0.24; // 示範小公主的肩寬（用來對映 pose.guide 座標！）
  const ay = h * 0.54 + dip;

  const guide = (pose && pose.guide) || {
    leftElbow: [-0.85, 0.35],
    leftWrist: [-0.75, 0.88],
    rightElbow: [0.85, 0.35],
    rightWrist: [0.75, 0.88],
    deco: ''
  };

  // 微幅動作韻律（揮揮手微微擺動，幫助小朋友秒懂動作！）
  const waveDx = (pose && pose.id === 'royal_wave') ? Math.sin(now * 0.009) * 0.14 : 0;
  const wandDy = (pose && pose.id === 'magic_wand') ? Math.sin(now * 0.008) * 0.08 : 0;

  const toPt = ([dx, dy], extraX = 0, extraY = 0) => ({
    x: ax + (dx + extraX) * sw,
    y: ay + (dy + extraY) * sw
  });

  const shL = { x: ax - sw * 0.48, y: ay };
  const shR = { x: ax + sw * 0.48, y: ay };
  const elL = toPt(guide.leftElbow);
  const wrL = toPt(guide.leftWrist, waveDx, wandDy);
  const elR = toPt(guide.rightElbow);
  const wrR = toPt(guide.rightWrist);

  // 1. 可愛公主蓬蓬裙與小腿
  const skirtBottom = Math.min(h - 14, ay + sw * 1.95 - dip * 0.35);
  // 小白襪與娃娃鞋
  g.fillStyle = '#fffdf8';
  g.strokeStyle = '#6b5344';
  g.lineWidth = 2.2;
  [-0.22, 0.22].forEach((side) => {
    g.beginPath();
    g.roundRect(ax + side * sw - 5, skirtBottom - 8, 10, 18, 4);
    g.fill();
    g.stroke();
    g.fillStyle = cfg.dressDark;
    g.beginPath();
    g.ellipse(ax + side * sw, skirtBottom + 10, 8, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#fffdf8';
  });

  // 蓬蓬裙身
  const dressGrad = g.createLinearGradient(ax, ay - 6, ax, skirtBottom);
  dressGrad.addColorStop(0, cfg.dressLight);
  dressGrad.addColorStop(0.45, cfg.dressMid);
  dressGrad.addColorStop(1, cfg.dressDark);
  g.fillStyle = dressGrad;
  g.strokeStyle = '#6b5344';
  g.lineWidth = 2.8;
  g.beginPath();
  g.moveTo(shL.x + 2, ay - 2);
  g.lineTo(shR.x - 2, ay - 2);
  g.quadraticCurveTo(ax + sw * 0.46, ay + sw * 0.55, ax + sw * 1.02, skirtBottom - 4);
  g.quadraticCurveTo(ax, skirtBottom + 10, ax - sw * 1.02, skirtBottom - 4);
  g.quadraticCurveTo(ax - sw * 0.46, ay + sw * 0.55, shL.x + 2, ay - 2);
  g.closePath();
  g.fill();
  g.stroke();

  // 裙身蕾絲光帶與小蝴蝶結
  g.fillStyle = 'rgba(255, 255, 255, 0.72)';
  g.beginPath();
  g.ellipse(ax, ay + sw * 0.54, sw * 0.42, 4.5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = cfg.accent;
  g.strokeStyle = '#6b5344';
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(ax, ay + sw * 0.54, 5.5, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // 2. 小公主的頭像（直接取自 renderBuiltInModelCanvas 裁切的桃桃/紫藤臉蛋，保留透明去背與完整笑容！）
  const headR = sw * 0.68;
  const headCy = ay - headR * 1.18;
  const portraitSrc = renderBuiltInModelCanvas(key, 'storybook');

  g.save();
  // 只裁掉領口以下，讓原本透明去背的頭型、臉頰與笑容完整呈現（不會有圓框）
  g.beginPath();
  g.rect(ax - headR * 1.45, headCy - headR * 1.45, headR * 2.9, headR * 2.75);
  g.clip();
  // 精準擷取 600x720 模特兒的臉部、下巴與髮型範圍
  g.drawImage(portraitSrc, 96, 84, 408, 466, ax - headR * 1.18, headCy - headR * 1.12, headR * 2.36, headR * 2.68);
  g.restore();

  // 3. 照著 pose.guide 擺放的可愛雙臂與泡泡袖
  const drawPrincessArm = (sh, el, wr) => {
    // 泡泡袖
    g.save();
    g.fillStyle = cfg.dressLight;
    g.strokeStyle = '#6b5344';
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(sh.x, sh.y + 1, sw * 0.24, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // 手臂外框（棕色繪本描邊）
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = '#6b5344';
    g.lineWidth = Math.max(10, sw * 0.24);
    g.beginPath();
    g.moveTo(sh.x, sh.y);
    g.quadraticCurveTo(el.x, el.y, wr.x, wr.y);
    g.stroke();

    // 手臂膚色內填
    g.strokeStyle = cfg.skinMid;
    g.lineWidth = Math.max(6, sw * 0.16);
    g.beginPath();
    g.moveTo(sh.x, sh.y);
    g.quadraticCurveTo(el.x, el.y, wr.x, wr.y);
    g.stroke();

    // 可愛圓圓小手
    g.fillStyle = cfg.skinHi;
    g.strokeStyle = '#6b5344';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(wr.x, wr.y, Math.max(6.5, sw * 0.14), 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
  };

  drawPrincessArm(shL, elL, wrL);
  drawPrincessArm(shR, elR, wrR);

  // 4. 動作專屬小道具與裝飾（讓小朋友一眼秒懂！）
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (guide.deco === 'heart') {
    g.font = `${Math.round(sw * 0.56)}px sans-serif`;
    g.fillText('💖', ax, ay - sw * 1.48);
  } else if (guide.deco === 'wand') {
    // 仙女棒從左手腕往斜上方延伸
    g.strokeStyle = '#f59e0b';
    g.lineWidth = 3.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(wrL.x, wrL.y);
    g.lineTo(wrL.x - sw * 0.45, wrL.y - sw * 0.55);
    g.stroke();
    g.font = `${Math.round(sw * 0.48)}px sans-serif`;
    g.fillText('⭐', wrL.x - sw * 0.48, wrL.y - sw * 0.60);
  } else if (guide.deco === 'crown_hands') {
    g.font = `${Math.round(sw * 0.5)}px sans-serif`;
    g.fillText('👑', ax, headCy - headR * 1.05);
  } else if (guide.deco === 'wish_star') {
    g.font = `${Math.round(sw * 0.46)}px sans-serif`;
    g.fillText('✨', ax, (wrL.y + wrR.y) / 2 - 4);
  } else if (guide.deco === 'curtsy') {
    g.font = `${Math.round(sw * 0.4)}px sans-serif`;
    g.fillText('⬇️', ax - sw * 1.25, ay + sw * 0.25);
    g.fillText('⬇️', ax + sw * 1.25, ay + sw * 0.25);
  } else if (guide.deco === 'wave') {
    g.font = `${Math.round(sw * 0.42)}px sans-serif`;
    g.fillText('✨', wrL.x - sw * 0.3, wrL.y - sw * 0.28);
  }
  g.restore();
}
