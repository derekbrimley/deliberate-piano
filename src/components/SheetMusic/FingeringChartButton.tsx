import React, { Suspense, lazy, useState } from 'react';
import { Button } from '@mui/joy';
import { BookOpen } from 'lucide-react';
import { SheetMusicOwner } from '../../types';

const SheetMusicViewer = lazy(() => import('./SheetMusicViewer'));

/**
 * Scale and arpeggio fingering charts (two pages from Derek's method book, cleaned up for the
 * monochrome screen): page 1 major scales + major arpeggios, page 2 harmonic minor scales +
 * minor arpeggios. Bundled in public/, opened in the sheet music viewer so pen notes work.
 */
export const FINGERING_CHARTS: SheetMusicOwner = {
  kind: 'reference',
  id: 'scale-fingering',
  name: 'Scale fingering',
  sheetMusic: {
    storagePath: '',
    url: '/reference/scale-fingering.pdf',
    fileName: 'scale-fingering.pdf',
    uploadedAt: new Date(0),
  },
};

/** Technique goals about scales or arpeggios get the fingering chart button too. */
export const isScaleWork = (text: string) => /\b(scales?|arpeggios?)\b/i.test(text);

interface FingeringChartButtonProps {
  uid: string;
  /** Rendered in the viewer toolbar, e.g. the section timer. Gets a close callback. */
  toolbarExtra?: (close: () => void) => React.ReactNode;
  sx?: React.ComponentProps<typeof Button>['sx'];
  size?: 'sm' | 'md' | 'lg';
}

export const FingeringChartButton: React.FC<FingeringChartButtonProps> = ({ uid, toolbarExtra, sx, size }) => {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button
        size={size}
        variant="outlined"
        color="neutral"
        startDecorator={<BookOpen size={18} />}
        onClick={() => setOpen(true)}
        sx={sx}
      >
        Fingering chart
      </Button>
      {open && (
        <Suspense fallback={null}>
          <SheetMusicViewer uid={uid} owner={FINGERING_CHARTS} onClose={close} toolbarExtra={toolbarExtra?.(close)} />
        </Suspense>
      )}
    </>
  );
};
