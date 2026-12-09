import {
  createInitialMascotState,
  detectFestivalSprite,
  getTimeGreeting,
  transitionMascotState,
} from '@/mascot/fsm';

describe('Mascot FSM', () => {
  it('returns time-of-day greeting sprites accurately', () => {
    expect(getTimeGreeting(new Date(2026, 4, 10, 6, 0)).sprite).toBe('greet_dawn');
    expect(getTimeGreeting(new Date(2026, 4, 10, 9, 0)).sprite).toBe('greet_morning');
    expect(getTimeGreeting(new Date(2026, 4, 10, 12, 30)).sprite).toBe('greet_noon');
    expect(getTimeGreeting(new Date(2026, 4, 10, 15, 0)).sprite).toBe('greet_afternoon');
    expect(getTimeGreeting(new Date(2026, 4, 10, 20, 0)).sprite).toBe('greet_evening');
    expect(getTimeGreeting(new Date(2026, 4, 10, 23, 30)).sprite).toBe('greet_night');
  });

  it('prioritizes festival sprites on holiday dates', () => {
    expect(detectFestivalSprite(new Date(2026, 11, 25))?.sprite).toBe('fest_christmas');
    expect(detectFestivalSprite(new Date(2026, 0, 1))?.sprite).toBe('fest_newyear');
    expect(detectFestivalSprite(new Date(2026, 9, 31))?.sprite).toBe('fest_halloween');
  });

  it('handles poke-to-sulk and pat-to-forgiven emotional chain', () => {
    let state = createInitialMascotState(new Date(2026, 4, 10, 10, 0));
    state = transitionMascotState(state, 'touch_poke');
    expect(state.sprite).toBe('surprised');

    state = transitionMascotState(state, 'touch_poke');
    expect(state.sprite).toBe('annoyed');

    state = transitionMascotState(state, 'touch_poke');
    expect(state.sprite).toBe('puffed');
    expect(state.isSulking).toBe(true);

    state = transitionMascotState(state, 'touch_poke');
    expect(state.sprite).toBe('sulk');

    // First pat -> coaxed
    state = transitionMascotState(state, 'touch_pat');
    expect(state.sprite).toBe('coaxed');
    expect(state.isSulking).toBe(true);

    // Second pat -> forgiven
    state = transitionMascotState(state, 'touch_pat');
    expect(state.sprite).toBe('forgiven');
    expect(state.isSulking).toBe(false);
    expect(state.pokeCount).toBe(0);
  });

  it('maps playback and importer lifecycle events to dedicated sprites', () => {
    let state = createInitialMascotState(new Date(2026, 4, 10, 10, 0));
    state = transitionMascotState(state, 'play_start');
    expect(state.sprite).toBe('listening');
    expect(state.isPlaying).toBe(true);

    state = transitionMascotState(state, 'search_start');
    expect(state.sprite).toBe('searching');

    state = transitionMascotState(state, 'import_done');
    expect(state.sprite).toBe('proud');
  });
});
