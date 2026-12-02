import { SessionLogSection } from '../types';
import { getGoal, getRepertoirePiece, updateGoal, updateRepertoirePiece } from './firebase';

// Redoing a block (after going back) replaces this session's entry instead of adding another
const withoutDate = <T,>(list: T[] | undefined, date: Date, dateOf: (x: T) => Date) =>
  (list || []).filter(x => dateOf(x)?.getTime?.() !== date.getTime());

/** Save one finished goal block's status and note onto the goal (or its sub-goal). */
export const recordGoalSection = async (section: SessionLogSection, date: Date): Promise<void> => {
  const goal = await getGoal(section.goalId);
  if (!goal) return;

  if (section.subGoalId && goal.subGoals) {
    const subGoals = goal.subGoals.map(sg => {
      if (sg.id !== section.subGoalId) return sg;
      return {
        ...sg,
        status: section.status,
        notes: section.notes || sg.notes,
        noteHistory: [
          ...withoutDate(sg.noteHistory, date, e => e.date),
          ...(section.notes ? [{ note: section.notes, date }] : []),
        ],
        completionHistory: [
          ...withoutDate(sg.completionHistory, date, d => d),
          ...(section.status === 'complete' ? [date] : []),
        ],
      };
    });
    const focusIds = goal.focusSubGoalIds ?? (goal.focusSubGoalId ? [goal.focusSubGoalId] : []);
    await updateGoal(goal.id, {
      subGoals,
      // A finished focus drops off the goal's focus list
      ...(section.status === 'complete' && {
        focusSubGoalIds: focusIds.filter(id => id !== section.subGoalId),
        focusSubGoalId: '',
      }),
    });
    return;
  }

  await updateGoal(goal.id, {
    status: section.status,
    ...(section.notes ? { notes: section.notes } : {}),
    noteHistory: [
      ...withoutDate(goal.noteHistory, date, e => e.date),
      ...(section.notes ? [{ note: section.notes, date }] : []),
    ],
    completionHistory: [
      ...withoutDate(goal.completionHistory, date, d => d),
      ...(section.status === 'complete' ? [date] : []),
    ],
  });
};

/** Mark repertoire pieces as played on `date`. */
export const markPiecesPlayed = async (pieceIds: string[], date: Date): Promise<void> => {
  for (const id of pieceIds) {
    const piece = await getRepertoirePiece(id);
    if (!piece) continue;
    await updateRepertoirePiece(id, {
      lastPlayedDate: date,
      // leaving the warmup again (after jumping back to it) doesn't add a second play
      practiceHistory: [date, ...withoutDate(piece.practiceHistory, date, d => d)],
    });
  }
};
