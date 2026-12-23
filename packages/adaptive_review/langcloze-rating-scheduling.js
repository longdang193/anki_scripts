// Append this to Deck Options > Custom Scheduling (global collection setting).
// Desktop uses the native add-on; only AnkiDroid runs this asynchronous bridge.
// This snippet changes only the chosen answer's compact customData, never
// scheduling intervals, ease or FSRS. A missing/stale handoff is a no-op.
if (/Android/i.test(navigator.userAgent)) {
  globalThis.__langclozeRatingScheduler = true;
  const root = document.querySelector('[data-langcloze-front][data-langcloze-rating-weighted="true"]');
  const name = root?.querySelector('#cloze')?.dataset.card || '';
  const branches = ['again','hard','good','easy'];
  const pattern = /^1\.[0-9a-f]{16}\.[0-9a-z]{1,11}\.(?:[0-9a-z]{1,7}:[1-4](?:,[0-9a-z]{1,7}:[1-4]){0,3})?$/;
  // Only an explicitly opted-in, limited-stage question can prepare feedback.
  const normal = states.current?.normal ?? states.current?.filtered?.rescheduling?.originalState;
  const days = normal?.new || normal?.learning || normal?.relearning ? 0 : normal?.review?.scheduledDays;
  const cutoff = Number(root?.dataset.langclozeFirstCharacterFromDays ?? 14);
  if (root && root.dataset.langclozeReady!=="true" && /^langcloze_reversed_clozeanything[1-5]$/i.test(name) &&
      Number.isInteger(days) && days >= 0 && days < cutoff && !root.__langclozeRatingBridge) {
    const prior=customData.again.lcw ?? null;
    const budget = Math.min(...branches.map(rating => {
      const data=customData[rating];
      if(!data || typeof data !== 'object' || (data.lcw != null && (typeof data.lcw !== "string" || !pattern.test(data.lcw)))) return 0;
      return 100-new TextEncoder().encode(JSON.stringify({...data,lcw:''})).length;
    }));
    if (budget >= 22 && (prior === null || (typeof prior==='string' && pattern.test(prior)))) {
      const deadline=performance.now()+3600;
      let accepting=true, resolvePayload, firstId=null;
      const payload=new Promise(resolve=>{resolvePayload=resolve;});
      const channel={prior,budget,cardId:null,open:()=>accepting && root.isConnected,
        submit(candidates){if(accepting && root.isConnected){accepting=false;resolvePayload(candidates);}},
        cancel(){if(accepting){accepting=false;resolvePayload(null);}}};
      root.__langclozeRatingBridge=channel;
      let timer;
      const untilDeadline = task => Promise.race([task,new Promise(resolve=>{
        timer=setTimeout(()=>resolve(null),Math.max(0,deadline-performance.now()));
      })]).finally(()=>clearTimeout(timer));
      try {
        // Native API can be injected late. Bind to the exact question ID;
        // the template compares its independently verified interval ID.
        while(accepting && root.isConnected && performance.now()<deadline) {
          if(typeof AnkiDroidJS === 'function') {
            const api=new AnkiDroidJS({version:'0.0.3',developer:'https://github.com/longdang193/anki_scripts'});
            let response;try { response=await untilDeadline(api.ankiGetCardId()); }catch{}
            if(response?.success){firstId=String(response.value);channel.cardId=firstId;break;}
          }
          await new Promise(resolve=>setTimeout(resolve,25));
        }
        if(firstId && root.isConnected && accepting) {
          const candidates=await untilDeadline(payload);
          if(candidates && root.isConnected && root.dataset.langclozeStage==='limited') {
            const api=new AnkiDroidJS({version:'0.0.3',developer:'https://github.com/longdang193/anki_scripts'});
            let last;try{last=await untilDeadline(api.ankiGetCardId());}catch{}
            if(last?.success && String(last.value)!==firstId) throw new Error('Langcloze rating question changed');
            if(last?.success && String(last.value)===firstId && root.isConnected &&
                branches.every(rating=>typeof candidates[rating]==='string' && pattern.test(candidates[rating]) &&
                  new TextEncoder().encode(JSON.stringify({...customData[rating],lcw:candidates[rating]})).length<=100)) {
              for(const rating of branches) customData[rating].lcw=candidates[rating];
            }
          }
        }
        // The native state mutation call must not pack the old question's
        // scheduling states after navigation to a different question.
        if(!root.isConnected) throw new Error('Langcloze rating question detached');
      } finally { accepting=false; }
    }
  }
}
