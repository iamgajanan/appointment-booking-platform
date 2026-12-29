import Link from "next/link";
import { PLAN_KEYS, PLAN_OFFERS, PLANS, SETUP_FEE } from "@/lib/plans";

const solutions = [
  ["🏥", "Clinics", "Book and reschedule appointments without phone queues."],
  ["💇", "Salons", "Manage haircut, facial, and treatment bookings."],
  ["🦷", "Dentists", "Make consultations and follow-ups easier to schedule."],
  ["🧑‍⚕️", "Doctors", "Give patients a simple way to request consultations."],
  ["🏋️", "Gyms", "Schedule trainer sessions and recurring visits."],
  ["🚗", "Service centers", "Organize vehicle service appointments and reminders."],
  ["🎓", "Coaching", "Book counselling sessions and discovery calls."],
  ["🏢", "Consultants", "Let clients book time around your availability."],
];

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export default function Home() {
  return <main className="site-shell">
    <nav className="nav container"><Link href="/" className="brand"><span className="brand-mark">✳</span> appointly</Link><div className="nav-links"><a href="#solutions">Solutions</a><a href="#pricing">Pricing</a><a href="#features">Features</a></div><div className="nav-actions"><Link href="/login" className="text-link">Log in</Link><Link href="/signup" className="button button-dark">Get started <span>↗</span></Link></div></nav>
    <section className="hero container"><div className="eyebrow"><span className="status-dot"/> Smart scheduling for every business</div><h1>Appointments that run<br/><span className="gradient-text">themselves.</span></h1><p className="hero-copy">A modern booking platform for clinics, salons, consultants, and every service business. Set your hours and services, share one link, and let customers book, move or cancel by themselves.</p><div className="hero-actions"><Link href="/signup" className="button button-dark button-large">Book a free demo <span>↗</span></Link><a href="#how-it-works" className="button button-light button-large">See how it works <span>↓</span></a></div><div className="hero-proof"><div className="avatars"><span>G</span><span>A</span><span>S</span><span>+</span></div><span>Built for simple, human scheduling</span></div></section>
    <section id="how-it-works" className="product-preview container"><div className="preview-window"><div className="preview-top"><span className="window-dots">● ● ●</span><span>appointly / overview</span><span>Example with sample data</span></div><div className="preview-body"><aside><div className="mini-brand">✳ appointly</div><div className="side-active">▦ Overview</div><div>◷ Calendar</div><div>⌘ Businesses</div><div>⚙ Settings</div></aside><div className="preview-main"><div className="preview-heading"><div><small>EXAMPLE DASHBOARD</small><h3>Good morning</h3></div><span className="mini-pill">Sample data</span></div><div className="metric-grid"><div><small>Appointments</small><strong>128</strong></div><div><small>Businesses</small><strong>2</strong></div><div><small>Booked hours</small><strong>86%</strong></div></div><div className="preview-chart"><div className="chart-title">Booking activity <span>Last 7 days</span></div><div className="bars">{[42,68,52,88,62,94,76,100,72,86,64,92].map((height, i) => <i key={i} style={{height: `${height}%`}} />)}</div></div></div></div></div></section>
    <section id="solutions" className="section container"><div className="section-heading"><div><div className="eyebrow">One platform. Every service.</div><h2>Made for the way<br/>your business works.</h2></div><p>From a solo consultant to a busy clinic, your booking page follows your own rules.</p></div><div className="solution-grid">{solutions.map(([icon, title, text]) => <div className="solution-card" key={title}><span className="solution-icon">{icon}</span><h3>{title}</h3><p>{text}</p></div>)}</div></section>
    <section id="features" className="section split-section"><div className="container split-grid"><div><div className="eyebrow">Designed around your time</div><h2>Flexible hours.<br/>Fewer missed bookings.</h2></div><div><p>Set different working hours for each day, add lunch breaks and holidays, and choose how late customers can cancel. Appointly only offers times that are really free, and stops double bookings.</p><div className="feature-list"><span>✓ Breaks, split days and holidays</span><span>✓ Confirmation and reminder emails</span><span>✓ Customers cancel and reschedule online</span><span>✓ Calendar and customer history</span></div></div></div></section>
    <section id="pricing" className="section container"><div className="center-heading"><div className="eyebrow">Simple, transparent pricing</div><h2>Flat monthly prices.</h2><p>No commission and no charge per booking. Pay yearly and get two months free.</p></div>
      <div className="pricing-grid">{PLAN_KEYS.map((key) => {
        const offer = PLAN_OFFERS[key];
        return <div className={`price-card ${key === "ai" ? "featured" : ""}`} key={key}>{key === "ai" && <span className="popular">Most complete</span>}<h3>{PLANS[key].name}</h3><p>{offer.note}</p><div className="price">{rupees(offer.monthly)}<small>/month</small></div><p className="price-year">or {rupees(offer.yearly)} a year</p><Link href={`/signup?plan=${key}`} className={`button ${key === "ai" ? "button-dark" : "button-light"}`}>Choose {PLANS[key].name} ↗</Link><div className="price-features">{offer.features.map((feature) => <span key={feature}>✓ {feature}</span>)}</div></div>;
      })}</div>
      <p className="price-notes">Prices are for one business, with as many doctors or staff as you need. One-time setup: {rupees(SETUP_FEE)}. WhatsApp and SMS charges, and GST where it applies, are extra. We agree everything with you before you pay.</p></section>
    <footer className="footer container"><Link href="/" className="brand"><span className="brand-mark">✳</span> appointly</Link><span>© 2026 Appointly. Built for better bookings.</span><div><Link href="/login">Login</Link><a href="#pricing">Pricing</a><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div></footer>
  </main>;
}
