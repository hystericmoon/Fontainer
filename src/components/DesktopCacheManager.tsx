import React, { useEffect } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { RefreshCw, Trash2 } from 'lucide-react';
import type { FontCacheStats } from '../services/desktopFontActivator';

export function formatCacheBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

interface DesktopCacheManagerProps {
  stats: FontCacheStats | null;
  busy: boolean;
  onRefresh: () => void;
  onPrune: () => void;
  onToggleAutoPrune: (enabled: boolean) => void;
}

export const DesktopCacheManager: React.FC<DesktopCacheManagerProps> = ({
  stats,
  busy,
  onRefresh,
  onPrune,
  onToggleAutoPrune,
}) => {
  useEffect(() => {
    onRefresh();
  }, [onRefresh]);

  const activeBytes = stats?.activeBytes ?? 0;
  const inactiveBytes = stats?.inactiveBytes ?? 0;
  const inactiveCount = stats?.inactiveCount ?? 0;
  const activeCount = stats?.activeCount ?? 0;
  const totalBytes = activeBytes + inactiveBytes;
  const hasReclaimable = inactiveBytes > 0 || inactiveCount > 0;
  const reclaimablePct = totalBytes > 0 ? Math.round((inactiveBytes / totalBytes) * 100) : 0;

  return (
    <Card padding={4} variant="muted" elevation="none">
      <VStack gap={3}>
        <HStack align="center" justify="between" gap={2}>
          <VStack gap={0.5}>
            <Heading level={4} weight="semibold">
              Disk Cache &amp; Storage
            </Heading>
            <Text type="supporting" color="secondary" size="sm">
              Safely clear inactive cached downloads without touching active OS fonts or zero-copy folders.
            </Text>
          </VStack>
          <Button
            variant="ghost"
            size="sm"
            label="Refresh"
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            isDisabled={busy}
            onClick={onRefresh}
          />
        </HStack>

        <ProgressBar
          label="Reclaimable inactive font cache"
          value={inactiveBytes}
          max={Math.max(totalBytes, 1)}
          variant={hasReclaimable ? 'warning' : 'success'}
          hasValueLabel
          formatValueLabel={() =>
            totalBytes > 0
              ? `${formatCacheBytes(totalBytes)} total (${reclaimablePct}% inactive)`
              : '0 MB cached'
          }
        />

        <HStack align="center" justify="between" gap={4} wrap="wrap">
          <VStack gap={0.5}>
            <Text type="label" color="secondary" size="xsm">
              Active Cache
            </Text>
            <Text type="body" weight="semibold" hasTabularNumbers>
              {formatCacheBytes(activeBytes)} ({activeCount.toLocaleString()}{' '}
              {activeCount === 1 ? 'folder' : 'folders'})
            </Text>
          </VStack>

          <VStack gap={0.5}>
            <Text type="label" color="secondary" size="xsm">
              Inactive (Reclaimable)
            </Text>
            <Text type="body" weight="semibold" hasTabularNumbers>
              {formatCacheBytes(inactiveBytes)} ({inactiveCount.toLocaleString()}{' '}
              {inactiveCount === 1 ? 'folder' : 'folders'})
            </Text>
          </VStack>

          <Button
            variant="primary"
            size="sm"
            label={
              busy
                ? 'Freeing Space…'
                : hasReclaimable
                  ? `Free ${formatCacheBytes(inactiveBytes)}`
                  : 'Cache Clean'
            }
            icon={<Trash2 className="w-3.5 h-3.5" />}
            isDisabled={busy || !hasReclaimable}
            onClick={onPrune}
          />
        </HStack>

        <Divider />

        <HStack align="center" justify="between" gap={3}>
          <VStack gap={0.5}>
            <Text type="body" weight="medium" size="sm">
              Auto-prune inactive cache on deactivate
            </Text>
            <Text type="supporting" color="secondary" size="xsm">
              Automatically delete cached font binaries when you deactivate a font to keep disk usage minimal.
            </Text>
          </VStack>
          <Switch
            size="sm"
            isLabelHidden
            label="Auto-prune inactive cache on deactivate"
            value={Boolean(stats?.autoPruneInactive)}
            isDisabled={busy || !stats}
            onChange={(next) => onToggleAutoPrune(next)}
          />
        </HStack>
      </VStack>
    </Card>
  );
};
