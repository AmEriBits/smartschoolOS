export const smartSchoolsHomeUrl = process.env.NEXT_PUBLIC_SMARTSCHOOLS_HOME_URL
  ?? (process.env.NODE_ENV === "production" ? "https://smartschool-os-chi.vercel.app" : "http://localhost:3000");
