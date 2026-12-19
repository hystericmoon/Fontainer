import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Switch } from '@astryxdesign/core/Switch';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Columns2, Star } from 'lucide-react';
import type { FontFamily, PreviewSettings } from '../types/font';
import { buildOpenTypeFeatureSettings, resolvePreviewWeight } from '../utils/fontFilter';
import {
  ensureAdobeKitStylesheet,
  ensureCustomFontLoaded,
  ensureFontshareFontLoaded,
  ensureGoogleFontLoaded,
  ensureRemoteFontLoaded,
} from '../utils/fontLoader';
import { observeFontPreview } from '../utils/fontPreviewScheduler';

interface FontGridProps {
  fonts: FontFamily[];
  selectedFontId: string;
  preview: PreviewSettings;
  compareIds: string[];
  scrollElement: HTMLElement | null;
  onSelectFont: (id: string) => void;
  onToggleActivate: (id: string) => void;
  onToggleStar: (id: string) => void;
  onToggleCompare: (id: string) => void;
}

const FontGridCard: React.FC<{
  font: FontFamily;
  selected: boolean;
  inCompare: boolean;
  preview: PreviewSettings;
  featureSettings: string;
  specimenText: string;
  onSelectFont: (id: string) => void;
  onToggleActivate: (id: string) => void;
  onToggleStar: (id: string) => void;
  onToggleCompare: (id: string) => void;
}> = React.memo(
  ({
    font,
    selected,
    inCompare,
    preview,
    featureSettings,
    specimenText,
    onSelectFont,
    onToggleActivate,
    onToggleStar,
    onToggleCompare,
  }) => {
    const cardRef = useRef<HTMLElement | null>(null);
    const fontRef = useRef(font);
    fontRef.current = font;

    useEffect(() => {
      const el = cardRef.current;
      const loadFace = () => {
        const f = fontRef.current;
        if (f.adobeKitId) {
          ensureAdobeKitStylesheet(f.adobeKitId);
        } else if (f.fontshareSlug) {
          ensureFontshareFontLoaded(f.fontshareSlug, f.styles);
        } else if (f.remotePreviewUrl) {
          void ensureRemoteFontLoaded(f.name, f.remotePreviewUrl);
        } else if (f.isCustomUpload) {
          void ensureCustomFontLoaded(f.id, f.name);
        } else if (f.libraryId === 'lib-google') {
          ensureGoogleFontLoaded(
            f.name,
            f.styles,
            f.isVariable && f.openTypeFeatures.includes('wght'),
          );
        }
      };

      if (!el) {
        loadFace();
        return;
      }
      return observeFontPreview(el, loadFace);
    }, [
      font.id,
      font.name,
      font.adobeKitId,
      font.fontshareSlug,
      font.remotePreviewUrl,
      font.isCustomUpload,
      font.libraryId,
      font.isVariable,
    ]);

    return (
      <article
        ref={cardRef}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/fontainer-font-id', font.id);
          e.dataTransfer.effectAllowed = 'copy';
        }}
        className={`font-card-cv group flex flex-col rounded-xl border transition-colors ${
          selected
            ? 'border-[#1b1b1b] dark:border-[#f1f1f1] bg-black/[0.02] dark:bg-white/[0.05]'
            : 'border-[var(--color-border)] bg-white dark:bg-[#262626] hover:border-neutral-400 dark:hover:border-neutral-600'
        }`}
      >
        {/* Card Header */}
        <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div onClick={(e) => e.stopPropagation()} className="shrink-0 flex items-center">
              <Switch
                size="sm"
                isLabelHidden
                label={font.activated ? `Deactivate ${font.name}` : `Activate ${font.name}`}
                value={font.activated}
                onChange={() => onToggleActivate(font.id)}
              />
            </div>
            <span className="text-[13px] font-semibold text-[var(--color-text-primary)] truncate">
              {font.name}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleStar(font.id)}
              aria-label={font.starred ? `Unstar ${font.name}` : `Star ${font.name}`}
              className={`p-1 rounded-md transition-colors cursor-pointer ${
                font.starred
                  ? 'text-amber-500'
                  : 'text-neutral-400 opacity-0 group-hover:opacity-100 hover:text-neutral-700 dark:hover:text-neutral-200'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${font.starred ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onToggleCompare(font.id)}
              aria-label={inCompare ? `Remove ${font.name} from Compare` : `Compare ${font.name}`}
              className={`p-1 rounded-md transition-colors cursor-pointer ${
                inCompare
                  ? 'bg-[#1b1b1b] text-white dark:bg-[#f1f1f1] dark:text-[#111111]'
                  : 'text-neutral-400 opacity-0 group-hover:opacity-100 hover:text-neutral-700 dark:hover:text-neutral-200'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Specimen Click Area */}
        <button
          type="button"
          onClick={() => onSelectFont(font.id)}
          aria-label={`Inspect ${font.name}`}
          className="flex-1 px-4 py-3 text-left flex flex-col justify-between gap-3 cursor-pointer"
          style={preview.backgroundColor ? { backgroundColor: preview.backgroundColor } : undefined}
        >
          <div
            className={`text-[52px] leading-none tracking-tight ${
              font.activated
                ? 'text-neutral-900 dark:text-neutral-100'
                : 'text-neutral-400 dark:text-neutral-500'
            }`}
            style={{
              fontFamily: font.cssFamily,
              fontWeight: resolvePreviewWeight(font, preview.fontWeight ?? 400),
              fontFeatureSettings: featureSettings,
              fontVariationSettings:
                font.isVariable && preview.variableAxes
                  ? `"wght" ${preview.variableAxes.wght}, "wdth" ${preview.variableAxes.wdth}, "slnt" ${preview.variableAxes.slnt}, "opsz" ${preview.variableAxes.opsz}`
                  : undefined,
              color: preview.foregroundColor || undefined,
            }}
          >
            Ag
          </div>
          <p
            className={`line-clamp-2 leading-snug ${
              font.activated
                ? 'text-neutral-700 dark:text-neutral-300'
                : 'text-neutral-400 dark:text-neutral-500'
            }`}
            style={{
              fontFamily: font.cssFamily,
              fontWeight: resolvePreviewWeight(font, preview.fontWeight ?? 400),
              fontSize: `${Math.min(Math.max(preview.fontSize * 0.55, 14), 24)}px`,
              fontFeatureSettings: featureSettings,
              fontVariationSettings:
                font.isVariable && preview.variableAxes
                  ? `"wght" ${preview.variableAxes.wght}, "wdth" ${preview.variableAxes.wdth}, "slnt" ${preview.variableAxes.slnt}, "opsz" ${preview.variableAxes.opsz}`
                  : undefined,
              textTransform: preview.textCase === 'none' ? undefined : preview.textCase,
              color: preview.foregroundColor || undefined,
            }}
          >
            {specimenText}
          </p>
        </button>

        {/* Clean Unboxed Metadata Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--color-border)] flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
          <span className="truncate">{font.foundry}</span>
          <span className="font-code tabular-nums whitespace-nowrap shrink-0">
            {font.styles.length} styles · {font.isVariable ? 'Variable' : font.format}
          </span>
        </div>
      </article>
    );
  },
);

function resolveGridColumns(width: number): number {
  if (width >= 1024) return 3;
  if (width >= 580) return 2;
  return 1;
}

export const FontGrid: React.FC<FontGridProps> = React.memo(
  ({
    fonts,
    selectedFontId,
    preview,
    compareIds,
    scrollElement,
    onSelectFont,
    onToggleActivate,
    onToggleStar,
    onToggleCompare,
  }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [columns, setColumns] = useState<number>(() =>
      typeof window !== 'undefined' ? resolveGridColumns(window.innerWidth - 520) : 3,
    );

    useEffect(() => {
      const target = containerRef.current ?? scrollElement;
      if (!target) return;
      const updateCols = (width: number) => {
        if (width > 0) setColumns(resolveGridColumns(width));
      };
      updateCols(target.clientWidth);

      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          updateCols(entry.contentRect.width);
        }
      });
      ro.observe(target);
      return () => ro.disconnect();
    }, [scrollElement]);

    const featureSettings = buildOpenTypeFeatureSettings(preview.openType);
    const specimenText = preview.text.trim() || 'Typography specimen';
    const compareIdSet = useMemo(() => new Set(compareIds), [compareIds]);
    const rowCount = Math.ceil(fonts.length / columns);

    const rowVirtualizer = useVirtualizer({
      count: rowCount,
      getScrollElement: () => scrollElement,
      estimateSize: () => 232,
      overscan: 4,
      measureElement: (el) => el.getBoundingClientRect().height,
    });

    const virtualRows = rowVirtualizer.getVirtualItems();

    if (!scrollElement) {
      return (
        <div
          ref={containerRef}
          data-testid="font-grid"
          className="p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4"
        >
          {fonts.slice(0, 36).map((font) => (
            <FontGridCard
              key={font.id}
              font={font}
              selected={font.id === selectedFontId}
              inCompare={compareIdSet.has(font.id)}
              preview={preview}
              featureSettings={featureSettings}
              specimenText={specimenText}
              onSelectFont={onSelectFont}
              onToggleActivate={onToggleActivate}
              onToggleStar={onToggleStar}
              onToggleCompare={onToggleCompare}
            />
          ))}
        </div>
      );
    }

    return (
      <div ref={containerRef} data-testid="font-grid" className="p-5">
        <div
          className="relative w-full"
          style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
        >
          {virtualRows.map((virtualRow) => {
            const startIndex = virtualRow.index * columns;
            const rowFonts = fonts.slice(startIndex, startIndex + columns);
            return (
              <div
                key={virtualRow.key}
                data-index={virtualRow.index}
                ref={rowVirtualizer.measureElement}
                className="absolute top-0 left-0 w-full pb-4 grid gap-4"
                style={{
                  transform: `translateY(${virtualRow.start}px)`,
                  gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                }}
              >
                {rowFonts.map((font) => (
                  <FontGridCard
                    key={font.id}
                    font={font}
                    selected={font.id === selectedFontId}
                    inCompare={compareIdSet.has(font.id)}
                    preview={preview}
                    featureSettings={featureSettings}
                    specimenText={specimenText}
                    onSelectFont={onSelectFont}
                    onToggleActivate={onToggleActivate}
                    onToggleStar={onToggleStar}
                    onToggleCompare={onToggleCompare}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  },
);
