import { useCallback, useEffect, useRef, useState } from 'react';
import type { SightResult } from '../lib/vision';
import { EntityTracker, type Entity, type SubjectChoice, resolveSubject } from '../lib/subjects';
export function useSubjects(sight: SightResult | null, contextKey: string) {
  const tracker = useRef(new EntityTracker());
  const [entities, setEntities] = useState<Entity[]>([]);
  const [choice, setChoice] = useState<SubjectChoice>(null);
  const [regionLost, setRegionLost] = useState(false);
  useEffect(() => {
    tracker.current = new EntityTracker();
    setEntities([]);
    setChoice(null);
    setRegionLost(false);
  }, [contextKey]);
  useEffect(() => {
    if (!sight) {
      setEntities([]);
      return;
    }
    setEntities(tracker.current.update(sight.detections, sight.sample.motion));
    if (sight.sample.motion > 0.16) setRegionLost(true);
  }, [sight]);
  const select = (next: SubjectChoice) => {
    setChoice(next);
    setRegionLost(false);
  };
  const invalidateRegion = useCallback(() => setRegionLost(true), []);
  return {
    entities,
    choice,
    resolved: resolveSubject(choice, entities, regionLost),
    select,
    invalidateRegion,
  };
}
