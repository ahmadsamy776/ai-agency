import { getGateway } from '../ai/gateway.js';
import { PROFILE_EXTRACT } from './prompts.js';
import { updateProfile } from '../services/profile.js';

/** Returns a SUGGESTED profile. Nothing is overwritten until the owner saves it (PUT /api/profile). */
export async function extractProfile({ cvText, links = [] }) {
  await updateProfile({ cvText });
  const { data, costUsd } = await getGateway().completeJson({
    tier: 'light', purpose: 'profile_extract', maxTokens: 2500, system: PROFILE_EXTRACT,
    prompt: `CV:\n${cvText}\n\nLINKS:\n${links.join('\n') || 'none'}`,
  });
  return {
    suggestion: {
      fullName: data.full_name ?? undefined, headline: data.headline, summary: data.summary,
      skills: data.skills ?? [], services: data.services ?? [], languages: data.languages ?? [],
      links: [...new Set([...(data.links ?? []), ...links])],
    },
    extras: { yearsExperience: data.years_experience ?? null, notableProjects: data.notable_projects ?? [] },
    costUsd,
  };
}
