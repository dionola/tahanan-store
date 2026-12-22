import { ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

const SECTIONS = [
  {
    title: 'This is a demo store',
    body: 'Tahanan is a portfolio project. Nothing is sold or delivered, and card payments run in Stripe test mode. Please use made-up details at checkout.',
  },
  {
    title: 'What we collect',
    body: 'What you type at checkout: name, email, mobile number and delivery address. We also keep your orders, reviews and wishlist, and your messages if you use the chat. Card numbers go to Stripe and never reach this store.',
  },
  {
    title: 'How it is used',
    body: 'To run the store: placing, showing and cancelling orders, and answering chat questions. Chat messages and search words are processed by AI models on Amazon Bedrock. We do not sell data or use it for advertising.',
  },
  {
    title: 'Your account',
    body: 'Signing in creates a private demo account for this browser. We use one cookie to keep you signed in and one to remember your bag.',
  },
]

export default function Privacy() {
  return (
    <div className="max-w-[1400px] mx-auto px-6 py-12">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <ShieldCheck className="w-8 h-8" />
          <h1 className="text-4xl font-bold uppercase tracking-tighter">Privacy Policy</h1>
        </div>
        <p className="text-muted-foreground">What this store keeps, and why</p>
      </div>
      <div className="max-w-2xl space-y-8 text-muted-foreground leading-relaxed">
        {SECTIONS.map(({ title, body }) => (
          <section key={title}>
            <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">{title}</h2>
            <p>{body}</p>
          </section>
        ))}
        <section>
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">Your rights</h2>
          <p>
            Under the Philippine Data Privacy Act (RA 10173) you can ask to see, correct or delete
            your data. Send a request through the{' '}
            <Link to="/contact" className="underline text-foreground">contact page</Link>.
          </p>
        </section>
      </div>
    </div>
  )
}
