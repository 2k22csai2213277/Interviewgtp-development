import { api } from "./api";

export interface Resume {
  id: string;
  file_name: string;
  extracted_skills: string[] | null;
  generated_question_ids: string[] | null;
  created_at: string;
}

export const resumesService = {
  async list() {
    const { data } = await api.get<{ resumes: Resume[] }>("/api/resume");
    return data.resumes;
  },

  async upload(file: File, aiConsent = true) {
    const form = new FormData();
    form.append("resume", file);
    form.append("aiConsent", aiConsent ? "true" : "false");
    const { data } = await api.post<{ resume: Resume }>("/api/resume/upload", form);
    return data.resume;
  },

  async remove(id: string) {
    await api.delete(`/api/resume/${id}`);
  }
};
