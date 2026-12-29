import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';

/** Initials for a person. Decorative: their name is always written next to it. */
export function PersonAvatar({ name, className }: { name?: string | null; className?: string }) {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? '?') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  return (
    <Avatar aria-hidden className={cn('size-8', className)}>
      <AvatarFallback className="bg-secondary text-xs font-medium text-secondary-foreground">{initials}</AvatarFallback>
    </Avatar>
  );
}
