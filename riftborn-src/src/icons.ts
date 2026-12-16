import { CalendarDays, ChartColumn, Eye, Megaphone, Rocket, ScrollText, Skull, Wrench, type LucideIcon } from 'lucide-react';
import type { PostType } from './posts';

// Line icons for the app's own interface (Lucide). Emojis stay only in what gets posted to Discord.

export const TYPE_ICON: Record<PostType, LucideIcon> = {
  update: Rocket,
  patch: ScrollText,
  peek: Eye,
  announce: Megaphone,
  event: CalendarDays,
  monster: Skull,
  poll: ChartColumn,
  maintenance: Wrench,
};

/** Size and stroke used everywhere, so icons look like one set. */
export const IC = { size: 18, strokeWidth: 1.75 } as const;
