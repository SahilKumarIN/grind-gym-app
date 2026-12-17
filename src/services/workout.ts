import { hygraphRequest } from "@/services/hygraph";

export interface WorkoutPayload {
  name: string;
  clerkId: string;
  startedAt: string;
  completedAt: string;
  duration: number;

  exercises: {
    exerciseId: string;
    name: string;
    slug: string;

    sets: {
      weight: number;
      reps: number;
      completed: boolean;
    }[];
  }[];

  totalSets: number;
  totalReps: number;
  totalVolumeKg: number;
  notes: string;
}

interface CreateWorkoutResponse {
  createWorkout: {
    id: string;
    name: string;
    totalSets: number;
    totalReps: number;
    totalVolumeKg: number;
  };
}

const CREATE_WORKOUT = `
  mutation CreateWorkout($data: WorkoutCreateInput!) {
    createWorkout(data: $data) {
      id
      name
      totalSets
      totalReps
      totalVolumeKg
    }
  }
`;

export const saveWorkout = async (workout: WorkoutPayload) => {
  const data = await hygraphRequest<CreateWorkoutResponse>(CREATE_WORKOUT, {
    data: workout,
  });

  if (!data.createWorkout?.id) {
    throw new Error("Unable to save workout.");
  }

  return data.createWorkout;
};
