import React, { useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { RefreshCw } from 'lucide-react';
import type { AdobeCoreSyncHealth } from '../services/desktopFontActivator';

interface AdobeCoreSyncHintProps {
  health: AdobeCoreSyncHealth | null;
  onRecheck: () => Promise<unknown>;
}

export const AdobeCoreSyncHint: React.FC<AdobeCoreSyncHintProps> = ({ health, onRecheck }) => {
  const [dismissed, setDismissed] = useState(false);
  const [checking, setChecking] = useState(false);

  if (dismissed || !health || !health.supported || health.healthy) {
    return null;
  }

  const handleRecheck = () => {
    if (checking) return;
    setChecking(true);
    void onRecheck().finally(() => setChecking(false));
  };

  return (
    <Banner
      container="section"
      status="warning"
      title={
        !health.running
          ? 'Adobe Core Sync is not running'
          : 'Adobe Fonts entitlements may be out of date'
      }
      description={
        health.message ??
        'Open Adobe Creative Cloud desktop to resume background Adobe Fonts syncing.'
      }
      isDismissable
      dismissLabel="Dismiss Adobe Core Sync notice"
      onDismiss={() => setDismissed(true)}
      endContent={
        <Button
          variant="secondary"
          size="sm"
          label={checking ? 'Checking…' : 'Re-check'}
          icon={<RefreshCw className="w-3.5 h-3.5" />}
          isDisabled={checking}
          onClick={handleRecheck}
        />
      }
    />
  );
};
