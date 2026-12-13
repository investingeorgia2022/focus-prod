import { DashboardAreaPlaceholder } from '../../i18n/types';
import { ProductLineId } from '../../platform/config/products';
import { PlaceholderPanel } from '../../components/common/PlaceholderPanel';

interface DashboardPageBodyProps {
  productId: ProductLineId;
  heading: string;
  subheading: string;
  primarySlot: DashboardAreaPlaceholder;
  secondarySlots: DashboardAreaPlaceholder[];
}

export function DashboardPageBody({
  productId,
  heading,
  subheading,
  primarySlot,
  secondarySlots,
}: DashboardPageBodyProps) {
  return (
    <div className="space-y-6">
      <div className="luxury-card rounded-xl px-6 py-5">
        <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-[#FFFFFF]">
          {heading}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">{subheading}</p>
      </div>

      <PlaceholderPanel
        slot={primarySlot}
        variant="primary"
        accent={productId}
      />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {secondarySlots.map((slot) => (
          <PlaceholderPanel
            key={slot.id}
            slot={slot}
            variant="secondary"
            accent={productId}
          />
        ))}
      </div>
    </div>
  );
}
