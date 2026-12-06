import { useTranslation } from 'next-i18next';
import CopyToClipboardButton from '@/components/shared/CopyToClipboardButton';
import { Button } from '@/components/shadcn/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/shadcn/ui/dialog';
import type { BillingPeriod } from './Pricing';

const billingAddress = 'billing@unicis.tech';

export default function LicenseRequestDialog({
  teamId,
  subscription,
  billingPeriod,
  open,
  onOpenChange,
}: {
  teamId: string;
  subscription: string;
  billingPeriod: BillingPeriod;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('license');
  const body = [
    `Team ID: ${teamId}`,
    'Hosting type: selfhosted',
    `Requested plan: ${subscription}`,
    `Billing period: ${billingPeriod}`,
  ].join('\r\n');
  const mailto = `mailto:${billingAddress}?subject=${encodeURIComponent(
    'Unicis license request'
  )}&body=${encodeURIComponent(body)}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('request-license')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <p className="text-sm">{billingAddress}</p>
          <div className="relative">
            <pre className="whitespace-pre-wrap break-words rounded border p-3 pr-12 text-sm">
              {body}
            </pre>
            <CopyToClipboardButton value={body} />
          </div>
        </div>
        <DialogFooter>
          <Button asChild>
            <a href={mailto}>{t('open-email-draft')}</a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
