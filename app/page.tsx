import Link from "next/link";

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

// Every feature listed on this page must exist in the app. Plans without a price are not available yet.
const plans = [
  { name: "Starter", price: "₹0", note: "Everything Appointly does today", features: ["Unlimited bookings", "More than one business", "Lunch breaks and holidays", "Email confirmations and reminders", "Customers can cancel and reschedule"] },
  { name: "Growth", price: null, note: "For growing teams", features: ["WhatsApp messages", "Online payments"] },
  { name: "Scale", price: null, note: "For platforms and agencies", features: ["Priority support", "Help with setup"] },
];

export default function Home() {
  return <main className="site-shell">
    <nav className="nav container"><Link href="/" className="brand"><span className="brand-mark">✳</span> appointly</Link><div className="nav-links"><a href="#solutions">Solutions</a><a href="#pricing">Pricing</a><a href="#features">Features</a></div><div className="nav-actions"><Link href="/login" className="text-link">Log in</Link><Link href="/signup" className="button button-dark">Get started <span>↗</span></Link></div></nav>
    <section className="hero container"><div className="eyebrow"><span className="status-dot"/> Smart scheduling for every business</div><h1>Appointments that run<br/><span className="gradient-text">themselves.</span></h1><p className="hero-copy">A modern booking platform for clinics, salons, consultants, and every service business. Set your hours and services, share one link, and let customers book, move or cancel by themselves.</p><div className="hero-actions"><Link href="/signup" className="button button-dark button-large">Start for free <span>↗</span></Link><a href="#how-it-works" className="button button-light button-large">See how it works <span>↓</span></a></div><div className="hero-proof"><div className="avatars"><span>G</span><span>A</span><span>S</span><span>+</span></div><span>Built for simple, human scheduling</span></div></section>
    <section id="how-it-works" className="product-preview container"><div className="preview-window"><div className="preview-top"><span className="window-dots">● ● ●</span><span>appointly / overview</span><span>Example with sample data</span></div><div className="preview-body"><aside><div className="mini-brand">✳ appointly</div><div className="side-active">▦ Overview</div><div>◷ Calendar</div><div>⌘ Businesses</div><div>⚙ Settings</div></aside><div className="preview-main"><div className="preview-heading"><div><small>EXAMPLE DASHBOARD</small><h3>Good morning</h3></div><span className="mini-pill">Sample data</span></div><div className="metric-grid"><div><small>Appointments</small><strong>128</strong></div><div><small>Businesses</small><strong>2</strong></div><div><small>Booked hours</small><strong>86%</strong></div></div><div className="preview-chart"><div className="chart-title">Booking activity <span>Last 7 days</span></div><div className="bars">{[42,68,52,88,62,94,76,100,72,86,64,92].map((height, i) => <i key={i} style={{height: `${height}%`}} />)}</div></div></div></div></div></section>
    <section id="solutions" className="section container"><div className="section-heading"><div><div className="eyebrow">One platform. Every service.</div><h2>Made for the way<br/>your business works.</h2></div><p>From a solo consultant to a busy clinic, your booking page follows your own rules.</p></div><div className="solution-grid">{solutions.map(([icon, title, text]) => <div className="solution-card" key={title}><span className="solution-icon">{icon}</span><h3>{title}</h3><p>{text}</p></div>)}</div></section>
    <section id="features" className="section split-section"><div className="container split-grid"><div><div className="eyebrow">Designed around your time</div><h2>Flexible hours.<br/>Fewer missed bookings.</h2></div><div><p>Set different working hours for each day, add lunch breaks and holidays, and choose how late customers can cancel. Appointly only offers times that are really free, and stops double bookings.</p><div className="feature-list"><span>✓ Breaks, split days and holidays</span><span>✓ Confirmation and reminder emails</span><span>✓ Customers cancel and reschedule online</span><span>✓ Calendar and customer history</span></div></div></div></section>
    <section id="pricing" className="section container"><div className="center-heading"><div className="eyebrow">Simple, transparent pricing</div><h2>Free today.</h2><p>Use everything Appointly offers now at no cost. Paid plans with more features are coming later.</p></div><div className="pricing-grid">{plans.map(plan => <div className={`price-card ${plan.price ? "featured" : ""}`} key={plan.name}>{plan.price && <span className="popular">Available now</span>}<h3>{plan.name}</h3><p>{plan.note}</p>{plan.price ? <><div className="price">{plan.price}<small>/month</small></div><Link href="/signup" className="button button-dark">Start for free ↗</Link></> : <div className="price price-soon">Coming soon</div>}<div className="price-features">{!plan.price && <span>Planned:</span>}{plan.features.map(feature => <span key={feature}>{plan.price ? "✓" : "•"} {feature}</span>)}</div></div>)}</div></section>
    <footer className="footer container"><Link href="/" className="brand"><span className="brand-mark">✳</span> appointly</Link><span>© 2026 Appointly. Built for better bookings.</span><div><Link href="/login">Login</Link><a href="#pricing">Pricing</a><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div></footer>
  </main>;
}
