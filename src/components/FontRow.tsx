import React, { useEffect, useRef, useState } from 'react';
import { Switch } from '@astryxdesign/core/Switch';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Copy,
  FolderPlus,
  Star,
  Trash2,
} from 'lucide-react';
import type { FontFamily, FontList, PreviewSettings } from '../types/font';
import {
  buildOpenTypeFeatureSettings,
  generateFontCssSnippet,
  resolvePreviewWeight,
} from '../utils/fontFilter';
import {
  ensureAdobeKitStylesheet,
  ensureCustomFontLoaded,
  ensureFontshareFontLoaded,
  ensureGoogleFontLoaded,
  ensureRemoteFontLoaded,
} from '../utils/fontLoader';
import { observeFontPreview } from '../utils/fontPreviewScheduler';

interface FontRowProps {
  font: FontFamily;
  libraryName: string;
  preview: PreviewSettings;
  selected: boolean;
  checked: boolean;
  expanded: boolean;
  inCompare: boolean;
  fontLists: FontList[];
  onSelect: (id: string) => void;
  onToggleCheck: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onToggleActivate: (id: string) => void;
  onToggleStyleActivate: (fontId: string, styleId: string) => void;
  onToggleStar: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onAddToList: (listId: string, fontId: string) => void;
  onRemoveFont?: (id: string) => void;
  onCopyCss: (snippet: string) => void;
}

const FontRowComponent: React.FC<FontRowProps> = ({
  font,
  libraryName,
  preview,
  selected,
  checked,
  expanded,
  inCompare,
  fontLists,
  onSelect,
  onToggleCheck,
  onToggleExpand,
  onToggleActivate,
  onToggleStyleActivate,
  onToggleStar,
  onToggleCompare,
  onAddToList,
  onRemoveFont,
  onCopyCss,
}) => {
  const [listMenuOpen, setListMenuOpen] = useState(false);
  const rowRef = useRef<HTMLElement | null>(null);
  const fontRef = useRef(font);
  fontRef.current = font;

  useEffect(() => {
    const el = rowRef.current;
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

  const featureSettings = buildOpenTypeFeatureSettings(preview.openType);
  const specimenText = preview.text.trim() || font.name;
  const activeStylesCount = font.styles.filter((s) => s.activated).length;
  const resolvedWeight = resolvePreviewWeight(font, preview.fontWeight ?? 400);

  const variationSettings =
    font.isVariable && preview.variableAxes
      ? `"wght" ${preview.variableAxes.wght}, "wdth" ${preview.variableAxes.wdth}, "slnt" ${preview.variableAxes.slnt}, "opsz" ${preview.variableAxes.opsz}`
      : undefined;

  const specimenStyle: React.CSSProperties = {
    fontFamily: font.cssFamily,
    fontWeight: resolvedWeight,
    fontSize: `${preview.fontSize}px`,
    lineHeight: preview.lineHeight,
    letterSpacing: `${preview.letterSpacing}em`,
    textTransform: preview.textCase === 'none' ? undefined : preview.textCase,
    textAlign: preview.textAlign,
    fontFeatureSettings: featureSettings,
    fontVariationSettings: variationSettings,
    color: preview.foregroundColor || undefined,
  };

  return (
    <article
      ref={rowRef}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/fontainer-font-id', font.id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      data-testid={`font-row-${font.id}`}
      className={`font-row-cv @container group border-b border-[var(--color-border)] transition-colors ${
        selected
          ? 'bg-black/[0.04] dark:bg-white/[0.06]'
          : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
      }`}
      style={preview.backgroundColor ? { backgroundColor: preview.backgroundColor } : undefined}
    >
      {/* Row Header Bar */}
      <div className="px-3 @sm:px-4 pt-3 pb-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 @sm:gap-2.5 min-w-0 flex-1 overflow-hidden">
          {/* Batch Checkbox */}
          <input
            type="checkbox"
            checked={checked}
            onChange={() => onToggleCheck(font.id)}
            aria-label={`Select ${font.name}`}
            className={`w-3.5 h-3.5 shrink-0 rounded accent-[#1b1b1b] dark:accent-[#f1f1f1] cursor-pointer transition-opacity ${
              checked ? 'opacity-100' : 'opacity-30 group-hover:opacity-100 focus:opacity-100'
            }`}
          />

          {/* Activation Switch (Astryx Switch) */}
          <div onClick={(e) => e.stopPropagation()} className="shrink-0 flex items-center">
            <Switch
              size="sm"
              isLabelHidden
              label={font.activated ? `Deactivate ${font.name}` : `Activate ${font.name}`}
              value={font.activated}
              onChange={() => onToggleActivate(font.id)}
            />
          </div>

          {/* Expand Styles Button */}
          <button
            type="button"
            onClick={() => onToggleExpand(font.id)}
            aria-expanded={expanded}
            aria-label={expanded ? `Collapse ${font.name} styles` : `Expand ${font.name} styles`}
            className="flex items-center gap-1 text-left min-w-0 shrink max-w-[200px] cursor-pointer group/name"
          >
            <span className="shrink-0 text-neutral-400 group-hover/name:text-neutral-700 dark:group-hover/name:text-neutral-200">
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </span>
            <span className="text-[13px] font-semibold text-[var(--color-text-primary)] truncate">
              {font.name}
            </span>
          </button>

          {/* Clean Unboxed Metadata */}
          <div className="hidden @md:flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 min-w-0 flex-1 overflow-hidden whitespace-nowrap">
            <span className="font-code tabular-nums shrink-0">
              {activeStylesCount}/{font.styles.length} styles
            </span>
            <span aria-hidden="true" className="hidden xl:inline shrink-0">·</span>
            <span className="hidden xl:inline shrink-0">{font.classification}</span>
            <span aria-hidden="true" className="hidden xl:inline shrink-0">·</span>
            <span className="hidden xl:inline shrink-0">{font.isVariable ? 'Variable' : font.format}</span>
            <span aria-hidden="true" className="hidden 2xl:inline shrink-0">·</span>
            <span className="hidden 2xl:inline truncate">{libraryName}</span>
          </div>
        </div>

        {/* Right Quick Actions */}
        <div
          className={`items-center gap-0.5 @sm:gap-1 shrink-0 relative ${
            font.starred || inCompare || listMenuOpen
              ? 'flex'
              : 'hidden group-hover:flex group-focus-within:flex @sm:flex'
          }`}
        >
          <button
            type="button"
            onClick={() => onToggleStar(font.id)}
            aria-label={font.starred ? `Unstar ${font.name}` : `Star ${font.name}`}
            aria-pressed={font.starred}
            title={font.starred ? 'Remove from Starred' : 'Add to Starred'}
            className={`h-6 w-6 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              font.starred
                ? 'text-amber-500'
                : 'text-neutral-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-neutral-700 dark:hover:text-neutral-200'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${font.starred ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onToggleCompare(font.id)}
            aria-label={inCompare ? `Remove ${font.name} from Compare` : `Compare ${font.name}`}
            aria-pressed={inCompare}
            title={inCompare ? 'Pinned in Compare' : 'Pin to Compare View'}
            className={`h-6 w-6 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              inCompare
                ? 'bg-[#1b1b1b] text-white dark:bg-[#f1f1f1] dark:text-[#111111]'
                : 'text-neutral-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-neutral-700 dark:hover:text-neutral-200'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
          </button>

          {/* Add to List Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setListMenuOpen((o) => !o)}
              aria-label={`Add ${font.name} to Font List`}
              aria-expanded={listMenuOpen}
              title="Add to Font List"
              className="h-6 w-6 flex items-center justify-center rounded-md text-neutral-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            {listMenuOpen && (
              <div
                role="menu"
                aria-label={`Add ${font.name} to list`}
                className="absolute right-0 top-7 z-30 w-48 py-1 rounded-lg bg-white dark:bg-[#262626] border border-[var(--color-border)] shadow-lg text-[12px]"
              >
                <div className="px-3 py-1 text-[11px] font-medium text-neutral-400">
                  Add to Font List
                </div>
                {fontLists.length === 0 ? (
                  <div className="px-3 py-1.5 text-neutral-400">No lists yet</div>
                ) : (
                  fontLists.map((list) => {
                    const alreadyIn = list.fontIds.includes(font.id);
                    return (
                      <button
                        key={list.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onAddToList(list.id, font.id);
                          setListMenuOpen(false);
                        }}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-left text-neutral-700 dark:text-neutral-200 hover:bg-[#1b1b1b] hover:text-white dark:hover:bg-[#f1f1f1] dark:hover:text-[#111111] transition-colors cursor-pointer"
                      >
                        <span className="truncate">{list.name}</span>
                        {alreadyIn && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onCopyCss(generateFontCssSnippet(font))}
            aria-label={`Copy CSS for ${font.name}`}
            title="Copy CSS @import"
            className="h-6 w-6 flex items-center justify-center rounded-md text-neutral-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          {font.isCustomUpload && onRemoveFont && (
            <button
              type="button"
              onClick={() => onRemoveFont(font.id)}
              aria-label={`Remove ${font.name}`}
              title="Remove uploaded font"
              className="h-6 w-6 flex items-center justify-center rounded-md text-neutral-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-500 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Live Specimen Preview Button (Line / Editorial / UI Card / Poster) */}
      <button
        type="button"
        onClick={() => onSelect(font.id)}
        aria-label={`Inspect ${font.name}`}
        className="w-full px-4 pt-1 pb-4 text-left block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1b1b1b] dark:focus-visible:ring-[#f1f1f1]"
      >
        {(preview.layoutMode ?? 'line') === 'editorial' ? (
          <div
            className="space-y-1.5 max-w-3xl"
            style={{
              fontFamily: font.cssFamily,
              fontWeight: resolvedWeight,
              fontFeatureSettings: featureSettings,
              fontVariationSettings: variationSettings,
              color: preview.foregroundColor || undefined,
            }}
          >
            <div className="text-[11px] uppercase tracking-[0.14em] opacity-60">
              {font.classification} · {font.foundry}
            </div>
            <div
              className="tracking-tight leading-tight text-neutral-950 dark:text-neutral-50"
              style={{
                fontSize: `${Math.min(Math.max(preview.fontSize, 22), 46)}px`,
                fontWeight: resolvedWeight,
              }}
            >
              {specimenText}
            </div>
            <p className="text-[15px] leading-relaxed text-neutral-600 dark:text-neutral-300">
              Good typography is invisible until it is missing — balanced proportions, crisp counters,
              and optical rhythm carry long-form reading effortlessly across screens.
            </p>
          </div>
        ) : (preview.layoutMode ?? 'line') === 'ui-card' ? (
          <div
            className="max-w-xl rounded-xl border border-[var(--color-border)] bg-black/[0.02] dark:bg-white/[0.03] p-3.5 flex items-center justify-between gap-4"
            style={{
              fontFamily: font.cssFamily,
              fontWeight: resolvedWeight,
              fontFeatureSettings: featureSettings,
              fontVariationSettings: variationSettings,
              color: preview.foregroundColor || undefined,
            }}
          >
            <div className="min-w-0 space-y-1">
              <div className="text-[11px] font-medium opacity-60">Monthly Recurring Revenue</div>
              <div
                className="text-[26px] tracking-tight leading-none text-neutral-950 dark:text-neutral-50"
                style={{ fontWeight: resolvedWeight }}
              >
                $48,290.00
              </div>
              <div className="text-[12.5px] opacity-75 truncate">{specimenText}</div>
            </div>
            <span className="shrink-0 px-3 py-1.5 rounded-lg bg-[#1b1b1b] text-white dark:bg-[#f1f1f1] dark:text-[#111111] text-[12px] font-medium">
              Get Started
            </span>
          </div>
        ) : (preview.layoutMode ?? 'line') === 'poster' ? (
          <div
            className="py-1 space-y-1"
            style={{
              fontFamily: font.cssFamily,
              fontWeight: resolvedWeight,
              fontFeatureSettings: featureSettings,
              fontVariationSettings: variationSettings,
              color: preview.foregroundColor || undefined,
            }}
          >
            <div
              className="tracking-tight leading-[1.02] text-neutral-950 dark:text-neutral-50 truncate"
              style={{
                fontSize: `${Math.min(Math.max(preview.fontSize * 1.45, 36), 78)}px`,
                fontWeight: resolvedWeight,
              }}
            >
              {font.name}
            </div>
            <div className="text-[13px] tracking-wide opacity-70 truncate">{specimenText}</div>
          </div>
        ) : (
          <div
            className={`w-full overflow-hidden text-ellipsis whitespace-nowrap transition-opacity ${
              font.activated
                ? 'text-neutral-950 dark:text-neutral-50'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
            style={specimenStyle}
          >
            {specimenText}
          </div>
        )}
      </button>

      {/* Expandable Family Styles Drawer */}
      {expanded && (
        <div className="px-4 pb-3 pt-1 ml-7 border-t border-[var(--color-border)] space-y-2">
          {font.styles.map((style) => (
            <div
              key={style.id}
              className="flex items-center gap-3 py-1.5 border-b border-black/[0.05] dark:border-white/[0.06] last:border-b-0"
            >
              <div onClick={(e) => e.stopPropagation()} className="shrink-0 flex items-center">
                <Switch
                  size="sm"
                  isLabelHidden
                  label={`${style.activated ? 'Deactivate' : 'Activate'} ${font.name} ${style.name}`}
                  value={style.activated}
                  onChange={() => onToggleStyleActivate(font.id, style.id)}
                />
              </div>

              <div className="w-36 shrink-0">
                <div className="text-[12px] font-medium text-neutral-800 dark:text-neutral-200">
                  {style.name}
                </div>
                <div className="text-[10px] font-code tabular-nums text-neutral-400">
                  {style.weight}
                  {style.fileSizeKb > 0 ? ` · ${style.fileSizeKb} KB` : ''}
                </div>
              </div>

              <div
                className={`flex-1 truncate ${
                  style.activated
                    ? 'text-neutral-900 dark:text-neutral-100'
                    : 'text-neutral-400 dark:text-neutral-500'
                }`}
                style={{
                  fontFamily: font.cssFamily,
                  fontWeight: style.weight,
                  fontStyle: style.italic ? 'italic' : 'normal',
                  fontSize: `${Math.min(Math.max(preview.fontSize * 0.72, 16), 44)}px`,
                  fontFeatureSettings: featureSettings,
                  textTransform: preview.textCase === 'none' ? undefined : preview.textCase,
                }}
              >
                {specimenText}
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
};

export const FontRow = React.memo(FontRowComponent);
