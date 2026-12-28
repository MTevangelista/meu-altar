import type { MassParish } from '@/lib/data/mass';
import type { CommunityChoice } from './mass-fields';

// Onde a pessoa pode cadastrar: comunidades ativas que ela gerencia.
export function communityChoices(parishes: MassParish[]): CommunityChoice[] {
  return parishes.flatMap((parish) =>
    parish.communities
      .filter((community) => community.canManage && community.active)
      .map(({ id, name, abbreviation }) => ({ id, name, abbreviation, parishId: parish.id, parishName: parish.name })),
  );
}

// A comunidade que vem pronta no formulário: a do filtro ou a primeira da paróquia aberta.
export function preselected(choices: CommunityChoice[], parishId: unknown, communityId: unknown): string {
  return (
    choices.find((choice) => choice.id === communityId) ??
    choices.find((choice) => choice.parishId === parishId) ??
    choices[0]
  ).id;
}
