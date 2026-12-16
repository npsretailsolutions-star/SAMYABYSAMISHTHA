import LoginClient from "./LoginClient";

export const metadata = { title: "Login | Samya By Samishtha" };

export default function AccountLoginPage() {
  return <LoginClient googleEnabled={Boolean(process.env.GOOGLE_CLIENT_ID)} />;
}
