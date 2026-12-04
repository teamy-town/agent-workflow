/**
 * The package that owns a set of skill ids declares their toggle metadata once;
 * every registration of such an id carries it, whichever object registers it.
 * A second registration of a bare skill object must not drop the switch.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { registerSkill, declareSkillMeta, getSkill, clearSkills, skillEnabledForAgent } from '../skill-registry.js';

beforeEach(() => clearSkills());

describe('declareSkillMeta', () => {
  it('a declared id carries its meta when registered after, and when registered before', () => {
    registerSkill({ id: 'early-kit', tools: [] });
    declareSkillMeta({ 'early-kit': { toggleable: true }, 'late-kit': { toggleable: true } });
    registerSkill({ id: 'late-kit', tools: [] });
    for (const id of ['early-kit', 'late-kit']) {
      expect(getSkill(id).meta).toEqual({ toggleable: true });
      expect(skillEnabledForAgent(getSkill(id), id, 'github')).toBe(false);
      expect(skillEnabledForAgent(getSkill(id), id, `github,${id}`)).toBe(true);
      expect(skillEnabledForAgent(getSkill(id), id, undefined)).toBe(true);
    }
  });

  it('a later bare registration of the same id keeps the declared meta', () => {
    declareSkillMeta({ 'kit-b': { toggleable: true } });
    registerSkill({ id: 'kit-b', tools: [], meta: { toggleable: false } });
    registerSkill({ id: 'kit-b', tools: [] });
    expect(getSkill('kit-b').meta).toEqual({ toggleable: true });
  });

  it('an undeclared id keeps its own meta', () => {
    registerSkill({ id: 'third-party', tools: [], meta: { toggleable: true } });
    expect(getSkill('third-party').meta).toEqual({ toggleable: true });
  });
});
