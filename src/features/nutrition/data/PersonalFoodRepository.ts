import type { MealInput } from "../domain/types";

export interface PersonalFoodTemplate {
  id: string;
  name: string;
  input: MealInput;
  revision: number;
  createdAt: string;
  updatedAt: string;
}
export interface PersonalFoodRepository {
  list(): Promise<PersonalFoodTemplate[]>;
  create(name: string, input: MealInput): Promise<PersonalFoodTemplate>;
  remove(id: string, revision: number): Promise<void>;
}
