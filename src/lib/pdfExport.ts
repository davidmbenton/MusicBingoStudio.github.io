import { jsPDF } from 'jspdf';
import type {
  CardDesignSettings,
  FreeSpaceIcon,
  GameSession,
  GeneratedCard,
  Track,
} from '../types/bingo';
import { generateCallOrder, generateDeck } from './bingoEngine';
import { CARD_THEMES, type CardTheme } from './themes';

/** Convert common Unicode punctuation to clean WinAnsi-safe equivalents for built-in PDF fonts */
function normalizePdfText(input: string): string {
  return (input || '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getColumnLetters(raw: string): string[] {
  const cleaned = normalizePdfText(raw).toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return ['B', 'I', 'N', 'G', 'O'];
  const chars = cleaned.slice(0, 5).split('');
  while (chars.length < 5) chars.push('');
  return chars;
}

/** Fit title and optional artist text cleanly inside a cell box with adaptive font sizing */
function drawFittedCellText(
  doc: jsPDF,
  titleRaw: string,
  artistRaw: string,
  showArtist: boolean,
  x: number,
  y: number,
  w: number,
  h: number,
  baseTitleSize: number,
) {
  const title = normalizePdfText(titleRaw);
  const artist = showArtist ? normalizePdfText(artistRaw) : '';
  if (!title) return;

  const padX = Math.min(2.2, w * 0.08);
  const padY = Math.min(2.0, h * 0.08);
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;

  let titleSize = baseTitleSize;
  let artistSize = Math.max(5.2, baseTitleSize * 0.72);
  let titleLines: string[] = [];
  let artistLines: string[] = [];
  let totalH = 0;

  // Shrink progressively until both title & artist fit inside cell height
  for (let step = 0; step < 12; step++) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(titleSize);
    titleLines = doc.splitTextToSize(title, innerW) as string[];
    const maxTitleLines = artist ? 3 : 4;
    if (titleLines.length > maxTitleLines && titleSize > 5.4) {
      titleSize -= 0.45;
      artistSize = Math.max(4.6, titleSize * 0.72);
      continue;
    }
    if (titleLines.length > maxTitleLines) {
      titleLines = titleLines.slice(0, maxTitleLines);
      const last = titleLines[maxTitleLines - 1];
      titleLines[maxTitleLines - 1] = last.length > 2 ? `${last.slice(0, -1).trim()}...` : last;
    }

    const titleLineH = titleSize * 0.352778 * 1.18;
    let artistLineH = 0;
    let gap = 0;

    if (artist) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(artistSize);
      artistLines = doc.splitTextToSize(artist, innerW) as string[];
      if (artistLines.length > 2 && artistSize > 4.6) {
        titleSize -= 0.45;
        artistSize = Math.max(4.5, titleSize * 0.72);
        continue;
      }
      if (artistLines.length > 2) {
        artistLines = artistLines.slice(0, 2);
        const last = artistLines[1];
        artistLines[1] = last.length > 2 ? `${last.slice(0, -1).trim()}...` : last;
      }
      artistLineH = artistSize * 0.352778 * 1.16;
      gap = Math.min(1.2, h * 0.045);
    } else {
      artistLines = [];
    }

    totalH = titleLines.length * titleLineH + gap + artistLines.length * artistLineH;
    if (totalH <= innerH || titleSize <= 5.0) {
      // Vertically center text block in cell
      const cx = x + w / 2;
      let cursorY = y + (h - totalH) / 2 + titleSize * 0.352778 * 0.85;

      doc.setTextColor(24, 24, 27);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(titleSize);
      for (const line of titleLines) {
        doc.text(line, cx, cursorY, { align: 'center' });
        cursorY += titleLineH;
      }

      if (artist && artistLines.length > 0) {
        cursorY += gap - titleSize * 0.352778 * 0.1 + (artistSize - titleSize) * 0.352778 * 0.15;
        doc.setTextColor(82, 82, 91);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(artistSize);
        for (const line of artistLines) {
          doc.text(line, cx, cursorY, { align: 'center' });
          cursorY += artistLineH;
        }
      }
      return;
    }

    titleSize -= 0.4;
    artistSize = Math.max(4.5, titleSize * 0.72);
  }
}

/** Crisp vector Free Space icon */
function drawFreeSpaceIcon(
  doc: jsPDF,
  icon: FreeSpaceIcon,
  cx: number,
  cy: number,
  radius: number,
  theme: CardTheme,
) {
  const [pr, pg, pb] = theme.primaryRgb;

  if (icon === 'disc') {
    doc.setFillColor(pr, pg, pb);
    doc.circle(cx, cy, radius, 'F');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.22);
    doc.circle(cx, cy, radius * 0.7, 'S');
    doc.setFillColor(255, 255, 255);
    doc.circle(cx, cy, radius * 0.32, 'F');
    doc.setFillColor(pr, pg, pb);
    doc.circle(cx, cy, radius * 0.11, 'F');
  } else if (icon === 'star') {
    doc.setFillColor(pr, pg, pb);
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const r = i % 2 === 0 ? radius : radius * 0.44;
      pts.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
    }
    doc.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      doc.lineTo(pts[i][0], pts[i][1]);
    }
    doc.close();
    doc.fill();
  } else if (icon === 'music') {
    doc.setFillColor(pr, pg, pb);
    doc.setDrawColor(pr, pg, pb);
    doc.setLineWidth(0.45);
    // Double eighth note vector glyph
    const noteY = cy + radius * 0.35;
    doc.ellipse(cx - radius * 0.34, noteY, radius * 0.24, radius * 0.18, 'F');
    doc.ellipse(cx + radius * 0.34, noteY - radius * 0.12, radius * 0.24, radius * 0.18, 'F');
    doc.line(cx - radius * 0.14, noteY, cx - radius * 0.14, cy - radius * 0.55);
    doc.line(cx + radius * 0.54, noteY - radius * 0.12, cx + radius * 0.54, cy - radius * 0.68);
    doc.setLineWidth(0.75);
    doc.line(cx - radius * 0.16, cy - radius * 0.55, cx + radius * 0.56, cy - radius * 0.68);
  }
}

/** Render one complete vector Music Bingo card inside the bounding box (x, y, w, h) */
function drawCard(
  doc: jsPDF,
  card: GeneratedCard,
  settings: CardDesignSettings,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: CardTheme,
) {
  const [pr, pg, pb] = theme.primaryRgb;
  const [sr, sg, sb] = theme.softTintRgb;

  // Determine inner layout vertically
  const isCompact = w < 145;
  const isShort = h < 145;
  const dense = isCompact || isShort;
  const outerPad = isShort ? 3.2 : Math.min(4.5, w * 0.032);
  const innerX = x + outerPad;
  const innerW = w - outerPad * 2;

  // Card outer white frame with subtle rounded hairline border
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2.8, 2.8, 'FD');

  // Header accent bar
  const titleText = normalizePdfText(settings.cardTitle) || 'Music Bingo';
  const subtitleText = normalizePdfText(settings.cardSubtitle);
  const headerH = isShort
    ? subtitleText ? 13.5 : 10.5
    : subtitleText ? (isCompact ? 17.5 : 22) : (isCompact ? 13 : 16.5);

  doc.setFillColor(pr, pg, pb);
  doc.roundedRect(innerX, y + outerPad, innerW, headerH, 2.0, 2.0, 'F');

  // Card title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  let titleFontSize = isShort ? 12.5 : isCompact ? 14 : 18.5;
  while (titleFontSize > 9 && doc.getTextWidth(titleText) > innerW - 10) {
    titleFontSize -= 0.5;
    doc.setFontSize(titleFontSize);
  }
  doc.setFontSize(titleFontSize);
  const titleY = subtitleText
    ? y + outerPad + headerH * (isShort ? 0.5 : 0.52)
    : y + outerPad + headerH * 0.64;
  doc.text(titleText, innerX + innerW / 2, titleY, { align: 'center' });

  // Subtitle
  if (subtitleText) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isShort ? 6.8 : isCompact ? 7.2 : 9.0);
    doc.setTextColor(240, 240, 242);
    const subTrunc = doc.splitTextToSize(subtitleText, innerW - 8)[0] || '';
    doc.text(subTrunc, innerX + innerW / 2, y + outerPad + headerH * (isShort ? 0.83 : 0.81), {
      align: 'center',
    });
  }

  // Reserve footer space
  const footerH =
    settings.showCardNumber || settings.showSeedFooter
      ? isShort ? 5.6 : isCompact ? 7.5 : 9
      : 2;

  // Reserve column header row
  const colHeaderH = settings.showColumnHeaders
    ? isShort ? 6.5 : isCompact ? 8.5 : 10.5
    : 0;
  const gapAfterHeader = isShort ? 1.8 : isCompact ? 2.5 : 3.5;

  // Calculate maximum 5x5 grid box that fits both width and remaining height
  const availTop = y + outerPad + headerH + gapAfterHeader + colHeaderH;
  const availH = h - (availTop - y) - outerPad - footerH;
  const gridSize = Math.min(innerW, availH);
  const gridW = innerW; // Slightly rectangular cells look crisp & maximize song text width!
  const gridH = isShort ? availH : Math.min(availH, gridSize * 1.18);
  const gridX = innerX;
  const gridY = availTop + Math.max(0, (availH - gridH) / 2);

  // Column header letters above the grid
  if (settings.showColumnHeaders) {
    const letters = getColumnLetters(settings.columnHeaderText);
    const colW = gridW / 5;
    const chY = gridY - colHeaderH;
    for (let c = 0; c < 5; c++) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isShort ? 10 : isCompact ? 11.5 : 14);
      doc.setTextColor(pr, pg, pb);
      doc.text(letters[c], gridX + colW * c + colW / 2, chY + colHeaderH * 0.72, {
        align: 'center',
      });
    }
  }

  // Draw 5x5 cells
  const cellW = gridW / 5;
  const cellH = gridH / 5;
  const baseTitleSize = Math.max(
    6.6,
    Math.min(10.5, isShort ? cellH * 0.42 : Math.min(cellW, cellH) * 0.285),
  );

  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const idx = row * 5 + col;
      const cell = card.cells[idx];
      const cx = gridX + col * cellW;
      const cy = gridY + row * cellH;

      if (cell.isFreeSpace) {
        doc.setFillColor(sr, sg, sb);
        doc.rect(cx, cy, cellW, cellH, 'F');
      } else if ((row + col) % 2 === 1) {
        doc.setFillColor(250, 250, 249);
        doc.rect(cx, cy, cellW, cellH, 'F');
      } else {
        doc.setFillColor(255, 255, 255);
        doc.rect(cx, cy, cellW, cellH, 'F');
      }

      // Crisp inner hairline cell border
      doc.setDrawColor(161, 161, 170);
      doc.setLineWidth(0.28);
      doc.rect(cx, cy, cellW, cellH, 'S');

      if (cell.isFreeSpace) {
        const freeLabel = normalizePdfText(settings.freeSpaceLabel) || 'FREE SPACE';
        const freeSub = normalizePdfText(settings.freeSpaceSublabel);
        const hasIcon = settings.freeSpaceIcon !== 'none';
        const centerX = cx + cellW / 2;

        if (hasIcon) {
          const iconR = Math.min(cellW, cellH) * 0.165;
          drawFreeSpaceIcon(
            doc,
            settings.freeSpaceIcon,
            centerX,
            cy + cellH * (freeSub ? 0.34 : 0.4),
            iconR,
            theme,
          );
        }

        doc.setTextColor(pr, pg, pb);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(dense ? 6.6 : 8.6);
        const lblLines = doc.splitTextToSize(freeLabel, cellW - 3) as string[];
        const lblY = cy + cellH * (hasIcon ? (freeSub ? 0.64 : 0.72) : (freeSub ? 0.46 : 0.54));
        doc.text(lblLines.slice(0, 2), centerX, lblY, { align: 'center' });

        if (freeSub) {
          doc.setTextColor(82, 82, 91);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(dense ? 5.2 : 6.6);
          const subLine = (doc.splitTextToSize(freeSub, cellW - 3) as string[])[0] || '';
          doc.text(subLine, centerX, cy + cellH * (hasIcon ? 0.85 : 0.74), { align: 'center' });
        }
      } else if (cell.track) {
        drawFittedCellText(
          doc,
          cell.track.title,
          cell.track.artist,
          settings.showArtist,
          cx,
          cy,
          cellW,
          cellH,
          baseTitleSize,
        );
      }
    }
  }

  // Outer strong grid border
  doc.setDrawColor(pr, pg, pb);
  doc.setLineWidth(0.75);
  doc.rect(gridX, gridY, gridW, gridH, 'S');

  // Footer with Card # and reproducible Deck Seed
  if (settings.showCardNumber || settings.showSeedFooter) {
    const footY = y + h - outerPad - (isShort ? 0.8 : 1.2);
    doc.setFont('courier', 'normal');
    doc.setFontSize(dense ? 6.4 : 7.8);
    doc.setTextColor(113, 113, 122);

    if (settings.showCardNumber) {
      const padded = String(card.cardNumber).padStart(
        Math.max(2, String(settings.startNumber + settings.cardCount - 1).length),
        '0',
      );
      doc.text(`Card #${padded}`, innerX, footY, { align: 'left' });
    }
    if (settings.showSeedFooter) {
      doc.text(`Seed ${card.seed}`, innerX + innerW, footY, { align: 'right' });
    }
  }
}

/** Tiny vector scissor mark at top/bottom of vertical dashed cut line */
function drawVerticalCutMarker(doc: jsPDF, x: number, y: number, flip: boolean) {
  doc.setDrawColor(113, 113, 122);
  doc.setLineWidth(0.28);
  const dir = flip ? -1 : 1;
  doc.circle(x - 1.3, y + dir * 0.9, 0.8, 'S');
  doc.circle(x + 1.3, y + dir * 0.9, 0.8, 'S');
  doc.line(x - 0.8, y + dir * 1.6, x + 0.9, y + dir * 3.8);
  doc.line(x + 0.8, y + dir * 1.6, x - 0.9, y + dir * 3.8);
}

/** Tiny vector scissor mark at left/right of horizontal dashed cut line */
function drawHorizontalCutMarker(doc: jsPDF, x: number, y: number, flip: boolean) {
  doc.setDrawColor(113, 113, 122);
  doc.setLineWidth(0.28);
  const dir = flip ? -1 : 1;
  doc.circle(x + dir * 0.9, y - 1.3, 0.8, 'S');
  doc.circle(x + dir * 0.9, y + 1.3, 0.8, 'S');
  doc.line(x + dir * 1.6, y - 0.8, x + dir * 3.8, y + 0.9);
  doc.line(x + dir * 1.6, y + 0.8, x + dir * 3.8, y - 0.9);
}

function safeFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'music-bingo'
  );
}

export async function exportCardsPdf(
  session: GameSession,
  onProgress?: (percent: number, label: string) => void,
): Promise<void> {
  const { settings, tracks, deckSeed } = session;
  const theme = CARD_THEMES[settings.theme] || CARD_THEMES.emerald;
  const cards = generateDeck(tracks, deckSeed, settings);

  const isTwoUp = settings.layout === '2-up';
  const orientation = settings.orientation ?? 'portrait';
  const isLandscape = orientation === 'landscape';

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: settings.paperSize === 'a4' ? 'a4' : 'letter',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  if (isTwoUp && !isLandscape) {
    // 2-Up Portrait: two cards stacked top & bottom with horizontal cut line
    const outerMarginX = 9;
    const outerMarginY = 7;
    const halfH = pageH / 2;
    const centerGap = 5.5;
    const cardW = pageW - outerMarginX * 2;
    const cardH = halfH - outerMarginY - centerGap;

    for (let i = 0; i < cards.length; i += 2) {
      if (i > 0) doc.addPage();

      // Top card
      drawCard(doc, cards[i], settings, outerMarginX, outerMarginY, cardW, cardH, theme);

      // Bottom card (if present)
      if (cards[i + 1]) {
        drawCard(doc, cards[i + 1], settings, outerMarginX, halfH + centerGap, cardW, cardH, theme);
      }

      // Horizontal dashed cut line across exact middle
      doc.setDrawColor(113, 113, 122);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([3, 2.5], 0);
      doc.line(5.5, halfH, pageW - 5.5, halfH);
      doc.setLineDashPattern([], 0);
      drawHorizontalCutMarker(doc, 2.0, halfH, false);
      drawHorizontalCutMarker(doc, pageW - 2.0, halfH, true);

      if (i % 8 === 0 || i + 2 >= cards.length) {
        const done = Math.min(i + 2, cards.length);
        onProgress?.(Math.round((done / cards.length) * 100), `Rendering cards ${done} of ${cards.length}...`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  } else if (isTwoUp && isLandscape) {
    // 2-Up Landscape: two cards side-by-side with vertical cut line
    const outerMarginX = 9;
    const outerMarginY = 9;
    const halfW = pageW / 2;
    const centerGap = 7;
    const cardW = halfW - outerMarginX - centerGap;
    const cardH = pageH - outerMarginY * 2;

    for (let i = 0; i < cards.length; i += 2) {
      if (i > 0) doc.addPage();

      // Left card
      drawCard(doc, cards[i], settings, outerMarginX, outerMarginY, cardW, cardH, theme);

      // Right card (if present)
      if (cards[i + 1]) {
        drawCard(doc, cards[i + 1], settings, halfW + centerGap, outerMarginY, cardW, cardH, theme);
      }

      // Vertical dashed cut line down exact middle
      doc.setDrawColor(113, 113, 122);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([3, 2.5], 0);
      doc.line(halfW, 4, halfW, pageH - 4);
      doc.setLineDashPattern([], 0);
      drawVerticalCutMarker(doc, halfW, 2.2, false);
      drawVerticalCutMarker(doc, halfW, pageH - 2.2, true);

      if (i % 8 === 0 || i + 2 >= cards.length) {
        const done = Math.min(i + 2, cards.length);
        onProgress?.(Math.round((done / cards.length) * 100), `Rendering cards ${done} of ${cards.length}...`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  } else {
    // 1-Up Portrait or Landscape
    const marginX = isLandscape ? 12 : 14;
    const marginY = isLandscape ? 10 : 14;
    const cardW = pageW - marginX * 2;
    const cardH = pageH - marginY * 2;

    for (let i = 0; i < cards.length; i++) {
      if (i > 0) doc.addPage();
      drawCard(doc, cards[i], settings, marginX, marginY, cardW, cardH, theme);

      if (i % 6 === 0 || i + 1 === cards.length) {
        const done = i + 1;
        onProgress?.(Math.round((done / cards.length) * 100), `Rendering card ${done} of ${cards.length}...`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  }

  onProgress?.(100, 'Saving PDF...');
  doc.save(`${safeFilename(session.name)}-cards-${settings.layout}-${orientation}-${deckSeed}.pdf`);
}

function drawCallSheetTable(
  doc: jsPDF,
  heading: string,
  subtitle: string,
  rows: Array<{ num: number; track: Track }>,
  theme: CardTheme,
  marginX: number,
  topStartY: number,
  footerSeed: string,
  addFirstPage: boolean,
) {
  if (addFirstPage) doc.addPage();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const tableW = pageW - marginX * 2;
  const [pr, pg, pb] = theme.primaryRgb;

  const colCheckW = 9;
  const colNumW = 10;
  const colTitleW = tableW * 0.44;
  const colArtistW = tableW * 0.31;
  const colNotesW = tableW - colCheckW - colNumW - colTitleW - colArtistW;

  const drawTableHeader = (y: number) => {
    doc.setFillColor(pr, pg, pb);
    doc.rect(marginX, y, tableW, 7.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('#', marginX + colNumW / 2, y + 5, { align: 'center' });
    doc.text('Call', marginX + colNumW + colCheckW / 2, y + 5, { align: 'center' });
    doc.text('Track Title', marginX + colNumW + colCheckW + 2, y + 5);
    doc.text('Artist', marginX + colNumW + colCheckW + colTitleW + 2, y + 5);
    doc.text('Played / Notes', marginX + colNumW + colCheckW + colTitleW + colArtistW + 2, y + 5);
    return y + 7.5;
  };

  // Section heading
  let curY = topStartY;
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(heading, marginX, curY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(113, 113, 122);
  doc.text(subtitle, pageW - marginX, curY, { align: 'right' });
  curY += 3.5;

  curY = drawTableHeader(curY);
  const rowH = 7.4;
  const bottomLimit = pageH - 16;

  for (let i = 0; i < rows.length; i++) {
    if (curY + rowH > bottomLimit) {
      doc.addPage();
      curY = 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(82, 82, 91);
      doc.text(`${heading} (continued)`, marginX, curY);
      curY += 3;
      curY = drawTableHeader(curY);
    }

    const row = rows[i];
    if (i % 2 === 1) {
      doc.setFillColor(248, 250, 249);
      doc.rect(marginX, curY, tableW, rowH, 'F');
    }

    doc.setDrawColor(228, 228, 231);
    doc.setLineWidth(0.2);
    doc.line(marginX, curY + rowH, marginX + tableW, curY + rowH);

    // Order number
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(String(row.num), marginX + colNumW / 2, curY + 4.9, { align: 'center' });

    // Checkbox vector square
    const boxSize = 3.4;
    const bx = marginX + colNumW + (colCheckW - boxSize) / 2;
    const by = curY + (rowH - boxSize) / 2;
    doc.setDrawColor(113, 113, 122);
    doc.setLineWidth(0.32);
    doc.rect(bx, by, boxSize, boxSize, 'S');

    // Track title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(24, 24, 27);
    const titleStr = normalizePdfText(row.track.title);
    const truncTitle = (doc.splitTextToSize(titleStr, colTitleW - 3.5) as string[])[0] || titleStr;
    doc.text(truncTitle, marginX + colNumW + colCheckW + 2, curY + 4.9);

    // Artist
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(82, 82, 91);
    const artistStr = normalizePdfText(row.track.artist) || '-';
    const truncArtist = (doc.splitTextToSize(artistStr, colArtistW - 3.5) as string[])[0] || artistStr;
    doc.text(truncArtist, marginX + colNumW + colCheckW + colTitleW + 2, curY + 4.9);

    // Notes underline
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.18);
    const nx = marginX + colNumW + colCheckW + colTitleW + colArtistW + 2;
    doc.line(nx, curY + 5.6, nx + colNotesW - 4, curY + 5.6);

    curY += rowH;
  }

  // Subtle seed stamp on bottom of last table page (page numbers added globally at end)
  void footerSeed;
}

export function exportCallSheetPdf(
  session: GameSession,
  includeAlphabeticalIndex = true,
): void {
  const { settings, tracks, deckSeed, callOrderSeed } = session;
  const theme = CARD_THEMES[settings.theme] || CARD_THEMES.emerald;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: settings.paperSize === 'a4' ? 'a4' : 'letter',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const [pr, pg, pb] = theme.primaryRgb;

  // Title banner
  doc.setFillColor(pr, pg, pb);
  doc.roundedRect(marginX, 12, pageW - marginX * 2, 24, 2.2, 2.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Master Call Sheet', marginX + 6, 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(235, 245, 238);
  doc.text(normalizePdfText(session.name), marginX + 6, 29);

  // Meta strip right side inside banner
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(255, 255, 255);
  doc.text(`Deck Seed: ${deckSeed}`, pageW - marginX - 6, 20, { align: 'right' });
  doc.text(`Call Seed: ${callOrderSeed}`, pageW - marginX - 6, 25, { align: 'right' });
  doc.text(`${tracks.length} tracks | ${settings.cardCount} cards (${settings.layout})`, pageW - marginX - 6, 30, { align: 'right' });

  // Quick game info line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(82, 82, 91);
  doc.text(
    `Generated ${new Date().toLocaleDateString()}   ·   Center Free Space: ${
      settings.freeSpaceEnabled ? normalizePdfText(settings.freeSpaceLabel) : 'Disabled'
    }   ·   Artist on cards: ${settings.showArtist ? 'Yes' : 'No'}`,
    marginX,
    42.5,
  );

  // Randomized call order table
  const ordered = generateCallOrder(tracks, callOrderSeed);
  drawCallSheetTable(
    doc,
    'Randomized Call Order',
    'Play top-to-bottom and check off each track',
    ordered.map((track, idx) => ({ num: idx + 1, track })),
    theme,
    marginX,
    50,
    deckSeed,
    false,
  );

  // Optional alphabetical lookup table for fast winner checks / shuffled Spotify playback
  if (includeAlphabeticalIndex && tracks.length > 0) {
    const alpha = [...tracks].sort((a, b) =>
      normalizePdfText(a.title).localeCompare(normalizePdfText(b.title)),
    );
    drawCallSheetTable(
      doc,
      'Alphabetical Track Index',
      'Quick lookup for shuffled playback & checks',
      alpha.map((track, idx) => ({ num: idx + 1, track })),
      theme,
      marginX,
      16,
      deckSeed,
      true,
    );
  }

  // Stamp consistent footers on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(228, 228, 231);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 11.5, pageW - marginX, pageH - 11.5);
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(113, 113, 122);
    doc.text(`Music Bingo Studio  ·  Deck Seed ${deckSeed}`, marginX, pageH - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  }

  doc.save(`${safeFilename(session.name)}-call-sheet-${deckSeed}.pdf`);
}
