import { useState, useEffect, useCallback } from 'react';
import { AppSettings } from '../../types';
import { SipAntrag, SipSession, VoteType } from '../types';
import { sipRealtime } from '../sipRealtime';

export function useSipSession(settings: AppSettings) {
  const [session, setSession] = useState<SipSession>(() => sipRealtime.getSession());

  useEffect(() => {
    sipRealtime.init(settings);
    setSession(sipRealtime.getSession());

    const unsubscribe = sipRealtime.subscribe(() => {
      setSession({ ...sipRealtime.getSession() });
    });

    return () => {
      unsubscribe();
    };
  }, [settings]);

  const updateVoteRecommendation = useCallback(
    (rec: { type: VoteType; note: string; updatedBy: string; isPublished?: boolean }) => {
      void sipRealtime.setVoteRecommendation(rec, settings);
    },
    [settings],
  );

  const importAntraegeAndStrategy = useCallback(
    (imported: SipAntrag[], strategyNotes?: string) => {
      void sipRealtime.importCombinedAntraegeAndStrategy(imported, strategyNotes, settings);
    },
    [settings],
  );

  return {
    session,
    setSession,
    updateVoteRecommendation,
    importAntraegeAndStrategy,
  };
}
