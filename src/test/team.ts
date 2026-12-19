import { newPerson } from '../domain/defaults';
import type { Person, Rating } from '../domain/types';

type Ratings = [r1: Rating, r2: Rating, o20: Rating, o: Rating, n: Rating];

// id, ratings R1/R2/O20/O/N
const TEAM: Array<[string, Ratings]> = [
  ['A', [4, 5, 2, 2, 1]],
  ['B', [5, 4, 3, 1, 2]],
  ['C', [1, 3, 4, 5, 3]],
  ['D', [3, 4, 2, 2, 5]],
  ['E', [2, 5, 3, 2, 4]],
  ['F', [4, 4, 1, 3, 5]],
  ['G', [5, 5, 3, 1, 1]],
  ['H', [3, 4, 3, 3, 2]],
];

/**
 * Eight made-up operators, A to H, each with different preferences. All tests and scenarios use
 * this team: no real names or answers belong in the repository. Each call returns fresh objects.
 */
export function syntheticTeam(): Person[] {
  return TEAM.map(([id, [R1, R2, O20, O, N]]) => {
    const person = newPerson(id, `Operátor ${id}`);
    person.prefs = { ...person.prefs, ratings: { R1, R2, O20, O, N } };
    return person;
  });
}
