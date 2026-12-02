import React from 'react';
import { Box, Button, IconButton, Typography } from '@mui/joy';
import { engravedNumeralsSx, smallCapsSx } from '../Engraving';
import { PauseIcon, PlayIcon, CheckIcon, ChevronRight, XIcon } from 'lucide-react';
import { formatTimeMinutesSecondsCompact } from '../../utils/formatting';

export interface BlockTimer {
  timeRemaining: number;
  isRunning: boolean;
  toggle: () => void;
}

interface BlockHeaderProps {
  position: number; // 1-based
  total: number;
  title: string;
  subtitle?: string;
  timer: BlockTimer;
  onExit: () => void;
}

/** Top bar of every practice block: position, title, timer. */
export const BlockHeader: React.FC<BlockHeaderProps> = ({ position, total, title, subtitle, timer, onExit }) => (
  <Box
    sx={{
      display: 'flex',
      alignItems: 'center',
      gap: 1.5,
      px: 2,
      py: 1.5,
      borderBottom: '2px solid',
      borderColor: 'neutral.outlinedBorder',
      bgcolor: 'background.surface',
      flexShrink: 0,
    }}
  >
    <IconButton variant="plain" color="neutral" onClick={onExit} aria-label="Leave session" sx={{ minWidth: 44, minHeight: 44 }}>
      <XIcon size={22} />
    </IconButton>
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography level="body-sm" sx={{ ...smallCapsSx, mb: 0.25 }}>
        {position} of {total}
      </Typography>
      <Typography level="title-lg" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {title}
      </Typography>
      {subtitle && (
        <Typography level="body-sm" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {subtitle}
        </Typography>
      )}
    </Box>
    <Typography level="h2" sx={{ ...engravedNumeralsSx, minWidth: '3.2ch', textAlign: 'right' }}>
      {formatTimeMinutesSecondsCompact(timer.timeRemaining)}
    </Typography>
    <IconButton
      variant="outlined"
      color="neutral"
      onClick={timer.toggle}
      aria-label={timer.isRunning ? 'Pause timer' : 'Resume timer'}
      sx={{ minWidth: 48, minHeight: 48 }}
    >
      {timer.isRunning ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
    </IconButton>
  </Box>
);

/** The session's sections, for the strip in the bottom bar. */
export interface SectionNav {
  items: { label: string; minutes: number; done: boolean }[];
  current: number; // 0-based
}

/**
 * Every section of the session as a row of measures, each as wide as its minutes.
 * Finished ones are ticked and filled grey, the current one sits between bold
 * barlines; tap any other to go there.
 */
const SectionStrip: React.FC<{ nav: SectionNav; onJump: (index: number) => void; disabled?: boolean }> = ({
  nav,
  onJump,
  disabled,
}) => {
  const currentRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [nav.current]);
  const bold = (i: number) => i === nav.current || i === nav.current + 1;
  return (
    <Box
      role="navigation"
      aria-label="Sections"
      sx={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        overflowX: 'auto',
        borderTop: '1px solid',
        borderBottom: '1px solid',
        borderColor: 'text.primary',
        scrollbarWidth: 'none',
      }}
    >
      {nav.items.map((item, i) => {
        const current = i === nav.current;
        return (
          <React.Fragment key={i}>
            <Box sx={{ width: bold(i) ? '3px' : '1px', bgcolor: 'text.primary', flexShrink: 0 }} />
            <Box
              component="button"
              ref={current ? currentRef : undefined}
              type="button"
              onClick={current ? undefined : () => onJump(i)}
              disabled={disabled}
              aria-current={current ? 'step' : undefined}
              aria-label={`${i + 1}. ${item.label}, ${item.minutes} min${item.done ? ', done' : ''}`}
              sx={{
                flex: `${Math.max(1, item.minutes)} 1 0`,
                minWidth: 104,
                minHeight: 56,
                px: 1.25,
                py: 0.5,
                border: 0,
                m: 0,
                font: 'inherit',
                color: 'text.primary',
                textAlign: 'left',
                cursor: current ? 'default' : 'pointer',
                bgcolor: item.done && !current ? 'neutral.softBg' : 'background.surface',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                overflow: 'hidden',
                '&:hover': current ? undefined : { bgcolor: 'neutral.softHoverBg' },
              }}
            >
              <Typography level="body-xs" sx={{ ...smallCapsSx, fontSize: '0.95rem', whiteSpace: 'nowrap' }}>
                {i + 1} · {item.minutes} min
              </Typography>
              <Typography
                level="body-sm"
                startDecorator={item.done ? <CheckIcon size={16} strokeWidth={3} /> : undefined}
                sx={{
                  fontWeight: current ? 800 : item.done ? 600 : 400,
                  textDecoration: current ? 'underline' : 'none',
                  textUnderlineOffset: '4px',
                  textDecorationThickness: '2px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
                  display: 'flex',
                }}
              >
                <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.label}
                </Box>
              </Typography>
            </Box>
          </React.Fragment>
        );
      })}
      <Box sx={{ width: nav.current === nav.items.length - 1 ? '3px' : '1px', bgcolor: 'text.primary', flexShrink: 0 }} />
    </Box>
  );
};

interface BlockFooterProps {
  isLast: boolean;
  onNext: () => void;
  nav: SectionNav;
  /** Leave this block for another section; the block saves its result first, like Next. */
  onJump: (index: number) => void;
  busy?: boolean;
}

/** Bottom bar of every practice block: the section strip and Next/Finish. */
export const BlockFooter: React.FC<BlockFooterProps> = ({ isLast, onNext, nav, onJump, busy }) => (
  <Box
    sx={{
      px: 2,
      py: 1.5,
      borderTop: '2px solid',
      borderColor: 'neutral.outlinedBorder',
      bgcolor: 'background.surface',
      flexShrink: 0,
      // leave room for the metronome button pinned to the bottom-right corner (see Metronome)
      pr: '88px',
      display: 'flex',
      alignItems: 'center',
      gap: 1.5,
    }}
  >
    <SectionStrip nav={nav} onJump={onJump} disabled={busy} />
    <Button
      size="lg"
      onClick={() => onNext()}
      loading={busy}
      endDecorator={isLast ? undefined : <ChevronRight size={20} />}
      sx={{ minHeight: 48, minWidth: 140, flexShrink: 0, bgcolor: '#000', '&:hover': { bgcolor: '#222' } }}
    >
      {isLast ? 'Finish' : 'Next'}
    </Button>
  </Box>
);
