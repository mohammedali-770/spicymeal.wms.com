// Prints the queue: draws the next slip out of sight, takes its picture and sends it to its printer. One slip at a
// time; a slip that fails is tried again later (print-core decides when) and, after a few tries, waits for the
// cashier's "Print again". Rendered by the till screen, so slips keep printing while cashiers change.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { jobDone, jobFailed, nextJob, type PrintJob } from '@/lib/print-core';
import { printStore, type Printing } from '@/lib/print';
import { printingAvailable, printPicture } from '@/lib/printer';
import { SlipView } from './PrintViews';

const CHECK_EVERY_MS = 5_000;

export function PrintHost({ printing }: { printing: Printing }) {
  const [job, setJob] = useState<PrintJob | null>(null);
  const [tick, setTick] = useState(0);
  const view = useRef<ComponentRef<typeof View>>(null);

  // pick the next slip that is due whenever the queue changes, and every few seconds for retries
  useEffect(() => { const id = setInterval(() => setTick((n) => n + 1), CHECK_EVERY_MS); return () => clearInterval(id); }, []);
  useEffect(() => {
    if (!printingAvailable || job) return;
    setJob(nextJob(printing.queue, printing.settings, new Date()));
  }, [printing.queue, printing.settings, job, tick]);

  const onLayout = () => {
    if (!job) return;
    const printer = printing.settings[job.role];
    // wait a frame so the slip is fully drawn before its picture is taken
    requestAnimationFrame(() => {
      void (async () => {
        try {
          if (!printer) throw new Error('No printer set');
          // view-shot's types predate React Native's element type, hence the cast
          const png = await captureRef(view as any, { format: 'png', result: 'base64' });
          await printPicture(printer, png, { barcode: job.slip.kind === 'kitchen' ? job.slip.barcode : null, qr: job.slip.tax?.qr ?? job.slip.full?.qr ?? null });
          await jobDone(printStore, job.id);
        } catch (e) {
          await jobFailed(printStore, job.id, (e as Error)?.message || 'Printer error', new Date());
        } finally {
          await printing.reload();
          setJob(null);
        }
      })();
    });
  };

  if (!job) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -5000, top: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View ref={view} onLayout={onLayout} collapsable={false}><SlipView slip={job.slip} /></View>
    </View>
  );
}
