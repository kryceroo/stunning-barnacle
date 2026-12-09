import { AuthForm } from "@/components/auth/AuthForm";
import { signup } from "@/lib/auth/actions";

export const metadata = { title: "회원가입" };

export default function SignupPage() {
  return <AuthForm mode="signup" action={signup} />;
}
