import { mount, type Piece } from 'ascii.rest';
import { banner, fonts, shadows, type BannerOptions, type FontName, type ShadowName } from 'ascii.rest/banner';
import * as aurora from 'ascii.rest/pieces/aurora';
import * as blackHole from 'ascii.rest/pieces/black-hole';
import * as bonsai from 'ascii.rest/pieces/bonsai';
import * as campfire from 'ascii.rest/pieces/campfire';
import * as cat from 'ascii.rest/pieces/cat';
import * as coffee from 'ascii.rest/pieces/coffee';
import * as cube from 'ascii.rest/pieces/cube';
import * as digitalClock from 'ascii.rest/pieces/digital-clock';
import * as dnaHelix from 'ascii.rest/pieces/dna-helix';
import * as donut from 'ascii.rest/pieces/donut';
import * as earth from 'ascii.rest/pieces/earth';
import * as fireflies from 'ascii.rest/pieces/fireflies';
import * as galaxy from 'ascii.rest/pieces/galaxy';
import * as matrixRain from 'ascii.rest/pieces/matrix-rain';
import * as synthwave from 'ascii.rest/pieces/synthwave';
import type { AsciiMetaConfig } from './types';

const PIECE_REGISTRY: Record<string, Piece> = {
  aurora,
  'black-hole': blackHole,
  blackhole: blackHole,
  bonsai,
  campfire,
  cat,
  coffee,
  cube,
  'digital-clock': digitalClock,
  digitalclock: digitalClock,
  'dna-helix': dnaHelix,
  dnahelix: dnaHelix,
  donut,
  earth,
  fireflies,
  galaxy,
  'matrix-rain': matrixRain,
  matrixrain: matrixRain,
  synthwave,
};

export const BUILTIN_ASCII_PIECES = [
  'donut',
  'cube',
  'galaxy',
  'black-hole',
  'matrix-rain',
  'aurora',
  'bonsai',
  'campfire',
  'cat',
  'coffee',
  'digital-clock',
  'dna-helix',
  'earth',
  'fireflies',
  'synthwave',
] as const;

export interface AsciiMountResult {
  element: HTMLElement;
  stop: () => void;
  introDurationMs: number;
  kind: 'banner' | 'piece';
}

function resolveFont(name?: string): FontName {
  if (name && name in fonts) {
    return name as FontName;
  }
  return 'slim';
}

function resolveShadow(name?: string): ShadowName | 'none' {
  if (name === 'none') return 'none';
  if (name && name in shadows) {
    return name as ShadowName;
  }
  return 'rounded';
}

function isValidHex(c: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(c);
}

function resolveColor(input?: string | string[]): BannerOptions['color'] {
  if (!input) return undefined;
  if (typeof input === 'string') {
    return isValidHex(input) ? input : undefined;
  }
  const valid = input.filter(isValidHex);
  return valid.length > 0 ? valid : undefined;
}

export function mountAsciiArt(
  container: HTMLElement,
  config: AsciiMetaConfig,
  opts: { defaultEffect?: 'type' | 'glint' | 'still' } = {},
): AsciiMountResult {
  const wrap = document.createElement('div');
  wrap.className = 'ascii-art-box';

  // Mode 1: Built-in animated piece from ascii.rest
  if (config.piece) {
    const key = config.piece.trim().toLowerCase();
    const piece = PIECE_REGISTRY[key];
    if (!piece) {
      const errEl = document.createElement('div');
      errEl.className = 'term-error';
      errEl.textContent = `ascii.rest: unknown piece "${config.piece}". Built-in: ${BUILTIN_ASCII_PIECES.join(', ')}`;
      wrap.appendChild(errEl);
      container.appendChild(wrap);
      return { element: wrap, stop: () => wrap.remove(), introDurationMs: 0, kind: 'piece' };
    }

    const useCanvas = Boolean(piece.meta.palette);
    const target = useCanvas ? document.createElement('canvas') : document.createElement('pre');
    target.className = useCanvas ? 'ascii-art-canvas is-piece' : 'ascii-art-pre is-piece';

    if (useCanvas) {
      const maxW = config.maxWidth ?? Math.min(480, Math.max(220, piece.meta.cols * 7));
      target.style.maxWidth = `${maxW}px`;
    } else if (typeof config.color === 'string') {
      target.style.color = config.color;
    }

    wrap.appendChild(target);
    container.appendChild(wrap);

    const stopMount = mount(target, piece, {
      fps: config.fps,
      motion: true,
    });

    return {
      element: wrap,
      stop: () => {
        stopMount();
        wrap.remove();
      },
      introDurationMs: config.delay ?? 850,
      kind: 'piece',
    };
  }

  // Mode 2: Text banner via ascii.rest/banner
  const rawText = (config.text ?? '').trim() || 'TERMINAL';
  const effect = config.effect ?? opts.defaultEffect ?? 'glint';
  const color = resolveColor(config.color);
  const shadowColor =
    typeof config.shadowColor === 'string' && isValidHex(config.shadowColor)
      ? config.shadowColor
      : undefined;

  try {
    const bannerPiece = banner(rawText, {
      font: resolveFont(config.font),
      shadow: resolveShadow(config.shadow),
      effect,
      speed: config.speed ?? 1.25,
      color,
      shadowColor,
      pixel: 2,
      gap: 1,
      pad: [0, 1],
      max: 74,
    });

    const useCanvas = Boolean(bannerPiece.meta.palette);
    const target = useCanvas ? document.createElement('canvas') : document.createElement('pre');
    target.className = useCanvas ? 'ascii-art-canvas is-banner' : 'ascii-art-pre is-banner';

    if (useCanvas) {
      const idealWidth = Math.min(config.maxWidth ?? 680, Math.max(260, bannerPiece.meta.cols * 9));
      target.style.maxWidth = `${idealWidth}px`;
    }

    wrap.appendChild(target);
    container.appendChild(wrap);

    const stopMount = mount(target, bannerPiece, {
      fps: config.fps,
      motion: true,
    });

    let autoDelay = 620;
    if (effect === 'type' && bannerPiece.motion.seconds > 0) {
      autoDelay = Math.min(1500, Math.max(480, Math.round(bannerPiece.motion.seconds * 1000) + 180));
    } else if (effect === 'still') {
      autoDelay = 360;
    }

    return {
      element: wrap,
      stop: () => {
        stopMount();
        wrap.remove();
      },
      introDurationMs: config.delay ?? autoDelay,
      kind: 'banner',
    };
  } catch {
    // Graceful fallback if text contains glyphs outside ascii.rest pixel font
    const fallback = document.createElement('pre');
    fallback.className = 'ascii-art-pre is-banner';
    fallback.textContent = rawText;
    wrap.appendChild(fallback);
    container.appendChild(wrap);
    return {
      element: wrap,
      stop: () => wrap.remove(),
      introDurationMs: config.delay ?? 350,
      kind: 'banner',
    };
  }
}
