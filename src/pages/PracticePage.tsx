import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Modal, ModalDialog, Stack, Typography } from '@mui/joy';
import { ActiveSession, BlockDraft, Goal, PracticeSessionLog, RepertoirePiece, SessionLogSection, SubGoal } from '../types';
import { createPracticeSession, getGoals, getRepertoirePieces, setActiveSession } from '../services/firebase';
import { markPiecesPlayed, recordGoalSection } from '../services/practice';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { GoalBlock } from '../components/Practice/GoalBlock';
import { WarmupBlock } from '../components/Practice/WarmupBlock';
import { FreePlayBlock } from '../components/Practice/FreePlayBlock';
import { SessionEnd } from '../components/Session/SessionEnd';
import { Metronome } from '../components/Session/Metronome';
import { ScaleKey } from '../utils/scales';
import { ChevronLeft } from 'lucide-react';

interface PracticePageProps {
  session: ActiveSession;
  onLeave: () => void; // back to Today (session kept for resume, or already cleared)
}

/**
 * Runs a session: one block at a time, one timer per block. After every block the
 * result is written to the goal / repertoire and the session itself is saved to the
 * profile, so a refresh resumes at the next block.
 */
export const PracticePage: React.FC<PracticePageProps> = ({ session: initial, onLeave }) => {
  const { user } = useAuth();
  const { showError } = useToast();
  const [session, setSession] = useState<ActiveSession>(initial);
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [pieces, setPieces] = useState<RepertoirePiece[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showExit, setShowExit] = useState(false);

  useEffect(() => {
    if (!user) return;
    Promise.all([getGoals(user.uid), getRepertoirePieces(user.uid)])
      .then(([g, p]) => {
        setGoals(g);
        setPieces(p);
      })
      .catch(e => setError((e as Error).message));
  }, [user]);

  // Notes typed in a goal block are kept on the session (drafts) and saved shortly
  // after typing stops, so going back to a block, or a refresh, brings them back.
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const draftTimer = useRef<number | null>(null);
  const flushDrafts = () => {
    if (draftTimer.current === null || !user) return;
    window.clearTimeout(draftTimer.current);
    draftTimer.current = null;
    setActiveSession(user.uid, sessionRef.current).catch(e => console.error('Could not save notes:', e));
  };
  useEffect(() => flushDrafts, []); // save pending notes when leaving the session
  const saveDraft = (index: number, draft: BlockDraft) => {
    const next = { ...sessionRef.current, drafts: { ...sessionRef.current.drafts, [index]: draft } };
    sessionRef.current = next;
    setSession(next);
    if (draftTimer.current !== null) window.clearTimeout(draftTimer.current);
    draftTimer.current = window.setTimeout(() => {
      draftTimer.current = -1; // let flushDrafts run
      flushDrafts();
    }, 1000);
  };

  if (!user) return null;
  if (error) return <Alert color="danger" sx={{ m: 2 }}>{error}</Alert>;
  if (!goals) return <Typography sx={{ p: 3 }}>Loading…</Typography>;

  const startedAt = new Date(session.startedAt);
  const total = session.blocks.length;
  const block = session.blocks[session.index];
  const goalFor = (id: string) => goals.find(g => g.id === id);
  // Blocks finished (left by Next or a jump); older saved sessions only had an index
  const done = new Set(session.done ?? session.blocks.map((_, i) => i).filter(i => i < session.index));
  const blockProps = {
    position: session.index + 1,
    total,
    isLast: session.index === total - 1,
    onExit: () => setShowExit(true),
    nav: {
      items: session.blocks.map((b, i) => ({
        label: b.kind === 'warmup' ? 'Warmup' : b.kind === 'freePlay' ? 'Free play' : goalFor(b.goalId)?.name ?? 'Goal',
        minutes: b.minutes,
        done: done.has(i),
      })),
      current: session.index,
    },
  };

  /**
   * Leave the current block for block `to` (default: the next one; past the last one is
   * the end screen), marking it done and saving progress (plus any side effect for it).
   */
  const advance = (patch: Partial<ActiveSession>, sideEffect?: () => Promise<void>, to = session.index + 1) => {
    if (draftTimer.current !== null) window.clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const next = { ...sessionRef.current, ...patch, done: [...new Set([...done, session.index])], index: to };
    setSession(next);
    (async () => {
      try {
        await sideEffect?.();
        await setActiveSession(user.uid, next);
      } catch (e) {
        console.error(e);
        showError('Could not save progress: ' + (e as Error).message);
      }
    })();
  };

  /** From the end screen, go back to the last block. */
  const goBack = () => {
    if (total === 0) return;
    const next = { ...sessionRef.current, index: total - 1 };
    setSession(next);
    setActiveSession(user.uid, next).catch(e => {
      console.error(e);
      showError('Could not save progress: ' + (e as Error).message);
    });
  };

  /**
   * A goal block was left (Next or a jump). Its sections replace any it logged on an
   * earlier visit, and its notes come back from the session's drafts if you return;
   * recordGoalSection likewise replaces (not repeats) this session's note on the goal.
   */
  const handleGoalDone = (sections: SessionLogSection[], to?: number) => {
    if (sections.length === 0) return advance({}, undefined, to);
    const goalId = sections[0].goalId;
    advance(
      { sections: [...sessionRef.current.sections.filter(s => s.goalId !== goalId), ...sections] },
      async () => {
        for (const section of sections) await recordGoalSection(section, startedAt);
      },
      to
    );
  };

  const handleSave = async (overallNotes: string) => {
    const planned = session.blocks.reduce((sum, b) => sum + b.minutes * 60, 0);
    const minutesOf = (kind: 'warmup' | 'freePlay') =>
      (session.blocks.find(b => b.kind === kind)?.minutes || 0) * 60;
    const log: Omit<PracticeSessionLog, 'id' | 'uid' | 'createdAt'> = {
      date: startedAt,
      plannedDuration: planned,
      actualDuration: Math.round((Date.now() - session.startedAt) / 1000),
      warmupDuration: minutesOf('warmup'),
      freePlayDuration: minutesOf('freePlay'),
      scalePracticed: session.scalePracticed,
      warmupRepertoireId: session.warmupRepertoireId,
      selectedGoals: [...new Set(session.blocks.flatMap(b => (b.kind === 'goal' ? [b.goalId] : [])))],
      sectionsCompleted: session.sections,
      subGoalsCompleted: session.sections,
      freePlayRepertoire: [],
      overallNotes,
    };
    try {
      await createPracticeSession(user.uid, log);
      await setActiveSession(user.uid, null);
      onLeave();
    } catch (e) {
      showError('Could not save session: ' + (e as Error).message);
    }
  };

  const discard = async () => {
    try {
      await setActiveSession(user.uid, null);
    } catch (e) {
      console.error(e);
    }
    onLeave();
  };

  const activeGoal = block?.kind === 'goal' ? goalFor(block.goalId) : undefined;

  let body: React.ReactNode;
  if (!block) {
    const planned = session.blocks.reduce((sum, b) => sum + b.minutes * 60, 0);
    body = (
      <Box sx={{ flex: 1, overflow: 'auto', px: 2 }}>
        {total > 0 && (
          <Button
            variant="plain"
            color="neutral"
            onClick={goBack}
            startDecorator={<ChevronLeft size={20} />}
            sx={{ minHeight: 48, mt: 1 }}
          >
            Back
          </Button>
        )}
        <SessionEnd
          plannedDuration={planned}
          actualDuration={Math.round((Date.now() - session.startedAt) / 1000)}
          completedSections={session.sections}
          onSave={handleSave}
        />
      </Box>
    );
  } else if (block.kind === 'warmup') {
    body = (
      <WarmupBlock
        key={session.index}
        uid={user.uid}
        minutes={block.minutes}
        scale={block.scale as ScaleKey}
        piece={pieces.find(p => p.id === block.repertoireId)}
        {...blockProps}
        onDone={(r, to) =>
          advance(
            { scalePracticed: r.scale, warmupRepertoireId: r.repertoireId },
            () => markPiecesPlayed(r.repertoireId ? [r.repertoireId] : [], startedAt),
            to
          )
        }
      />
    );
  } else if (block.kind === 'freePlay') {
    body = (
      <FreePlayBlock
        key={session.index}
        uid={user.uid}
        minutes={block.minutes}
        pieces={pieces}
        {...blockProps}
        onDone={to => advance({}, undefined, to)}
      />
    );
  } else if (!activeGoal) {
    // Goal was deleted since the session started
    body = (
      <Stack spacing={2} sx={{ p: 3 }}>
        <Typography>This goal no longer exists.</Typography>
        <Button onClick={() => advance({})}>Next</Button>
      </Stack>
    );
  } else {
    body = (
      <GoalBlock
        key={session.index}
        uid={user.uid}
        goal={activeGoal}
        focuses={(block.subGoalIds ?? (block.subGoalId ? [block.subGoalId] : []))
          .map(id => activeGoal.subGoals?.find(sg => sg.id === id))
          .filter((sg): sg is SubGoal => !!sg)}
        minutes={block.minutes}
        {...blockProps}
        draft={session.drafts?.[session.index]}
        onDraftChange={d => saveDraft(session.index, d)}
        onDone={handleGoalDone}
      />
    );
  }

  return (
    <Box sx={{ height: '100dvh', display: 'flex', flexDirection: 'column', bgcolor: 'background.body' }}>
      {body}

      {block && <Metronome suggestedBpm={activeGoal?.targetBpm} />}

      <Modal open={showExit} onClose={() => setShowExit(false)}>
        <ModalDialog>
          <Typography level="h4">Leave this session?</Typography>
          <Typography>
            Finished blocks are already saved. You can resume from block {session.index + 1} on Today, or
            discard the rest of the session.
          </Typography>
          <Stack spacing={1.5} sx={{ mt: 2 }}>
            <Button size="lg" onClick={onLeave} sx={{ bgcolor: '#000' }}>Leave, resume later</Button>
            <Button size="lg" variant="outlined" color="danger" onClick={discard}>Discard session</Button>
            <Button size="lg" variant="plain" color="neutral" onClick={() => setShowExit(false)}>Keep practicing</Button>
          </Stack>
        </ModalDialog>
      </Modal>
    </Box>
  );
};
