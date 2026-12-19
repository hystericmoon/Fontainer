import React, { useEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { FontFamily, FontList, PreviewSettings } from '../types/font';
import { FontRow } from './FontRow';

interface VirtualizedFontListProps {
  fonts: FontFamily[];
  libraryMap: Record<string, string>;
  preview: PreviewSettings;
  selectedFontId: string | null;
  checkedIdSet: Set<string>;
  expandedFamilyIds: Record<string, boolean>;
  compareIdSet: Set<string>;
  fontLists: FontList[];
  scrollElement: HTMLElement | null;
  scrollToFontIndex?: number | null;
  onSelect: (id: string) => void;
  onToggleCheck: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onToggleActivate: (id: string) => void;
  onToggleStyleActivate: (fontId: string, styleId: string) => void;
  onToggleStar: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onAddToList: (listId: string, fontId: string) => void;
  onRemoveFont: (id: string) => void;
  onCopyCss: (snippet: string) => void;
}

export const VirtualizedFontList: React.FC<VirtualizedFontListProps> = React.memo(
  ({
    fonts,
    libraryMap,
    preview,
    selectedFontId,
    checkedIdSet,
    expandedFamilyIds,
    compareIdSet,
    fontLists,
    scrollElement,
    scrollToFontIndex,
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
    const estimateRowHeight = (index: number) => {
      const font = fonts[index];
      const layoutMode = preview.layoutMode ?? 'line';
      let base =
        layoutMode === 'editorial'
          ? 176
          : layoutMode === 'ui-card'
            ? 168
            : layoutMode === 'poster'
              ? Math.max(132, Math.round(preview.fontSize * 1.65) + 74)
              : Math.max(92, Math.round(preview.fontSize * preview.lineHeight) + 60);

      if (font && expandedFamilyIds[font.id]) {
        base += font.styles.length * 56 + 24;
      }
      return base;
    };

    const virtualizer = useVirtualizer({
      count: fonts.length,
      getScrollElement: () => scrollElement,
      estimateSize: estimateRowHeight,
      overscan: 6,
      getItemKey: (index) => fonts[index]?.id ?? index,
      measureElement: (el) => el.getBoundingClientRect().height,
    });

    useEffect(() => {
      if (
        typeof scrollToFontIndex === 'number' &&
        scrollToFontIndex >= 0 &&
        scrollToFontIndex < fonts.length
      ) {
        virtualizer.scrollToIndex(scrollToFontIndex, { align: 'auto' });
      }
    }, [scrollToFontIndex, fonts.length, virtualizer]);

    if (!scrollElement) {
      return (
        <div data-testid="font-list">
          {fonts.slice(0, 30).map((font) => (
            <FontRow
              key={font.id}
              font={font}
              libraryName={libraryMap[font.libraryId] ?? 'Library'}
              preview={preview}
              selected={selectedFontId === font.id}
              checked={checkedIdSet.has(font.id)}
              expanded={Boolean(expandedFamilyIds[font.id])}
              inCompare={compareIdSet.has(font.id)}
              fontLists={fontLists}
              onSelect={onSelect}
              onToggleCheck={onToggleCheck}
              onToggleExpand={onToggleExpand}
              onToggleActivate={onToggleActivate}
              onToggleStyleActivate={onToggleStyleActivate}
              onToggleStar={onToggleStar}
              onToggleCompare={onToggleCompare}
              onAddToList={onAddToList}
              onRemoveFont={onRemoveFont}
              onCopyCss={onCopyCss}
            />
          ))}
        </div>
      );
    }

    const virtualItems = virtualizer.getVirtualItems();

    return (
      <div
        data-testid="font-list"
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualItems.map((virtualRow) => {
          const font = fonts[virtualRow.index];
          if (!font) return null;
          return (
            <div
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${virtualRow.start}px)` }}
            >
              <FontRow
                font={font}
                libraryName={libraryMap[font.libraryId] ?? 'Library'}
                preview={preview}
                selected={selectedFontId === font.id}
                checked={checkedIdSet.has(font.id)}
                expanded={Boolean(expandedFamilyIds[font.id])}
                inCompare={compareIdSet.has(font.id)}
                fontLists={fontLists}
                onSelect={onSelect}
                onToggleCheck={onToggleCheck}
                onToggleExpand={onToggleExpand}
                onToggleActivate={onToggleActivate}
                onToggleStyleActivate={onToggleStyleActivate}
                onToggleStar={onToggleStar}
                onToggleCompare={onToggleCompare}
                onAddToList={onAddToList}
                onRemoveFont={onRemoveFont}
                onCopyCss={onCopyCss}
              />
            </div>
          );
        })}
      </div>
    );
  },
);
