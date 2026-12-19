import { useState } from "react";
import "./App.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:4000";

type Centre = {
  centreId: string;
  centreName: string;
  centreCode: string;
  city: string;
  totalCapacity: number;
  totalAllocated: number;
  totalRemaining: number;
  accessibleCapacity: number;
  accessibleAllocated: number;
  accessibleRemaining: number;
  generalCapacity: number;
  generalAllocated: number;
  generalRemaining: number;
};

type Capacity = {
  examId: string;
  examTitle: string;
  examDate: string;
  totalCapacity: number;
  totalAllocated: number;
  totalRemaining: number;
  centres: Centre[];
  source: string;
};

export default function App() {
  const [examId, setExamId] = useState("");
  const [capacity, setCapacity] = useState<Capacity | null>(null);
  const [candidateId, setCandidateId] = useState("");
  const [amount, setAmount] = useState("500");
  const [providerEventId, setProviderEventId] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("SUCCESS");
  const [allocationCandidate, setAllocationCandidate] = useState("");
  const [allocationExam, setAllocationExam] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function request(url: string, options?: RequestInit) {
    const response = await fetch(`${API}${url}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options?.headers,
      },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Request failed");
    }

    return data;
  }

  async function loadCapacity(e?: React.FormEvent) {
    e?.preventDefault();
    if (!examId.trim()) return setMessage("Enter an examination ID.");

    setLoading(true);
    setMessage("");

    try {
      const data = await request(
        `/api/exams/${encodeURIComponent(examId)}/capacity`
      );
      setCapacity(data);
      setMessage("Capacity information loaded successfully.");
    } catch (error) {
      setCapacity(null);
      setMessage(error instanceof Error ? error.message : "Unable to load capacity.");
    } finally {
      setLoading(false);
    }
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const data = await request("/api/payments/callback", {
        method: "POST",
        body: JSON.stringify({
          candidateId,
          amount: Number(amount),
          providerEventId,
          status: paymentStatus,
        }),
      });

      setMessage(`${data.message}. Payment ID: ${data.paymentId || "Already processed"}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Payment failed.");
    } finally {
      setLoading(false);
    }
  }

  async function submitAllocation(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const data = await request("/api/allocations", {
        method: "POST",
        body: JSON.stringify({
          candidateId: allocationCandidate,
          examId: allocationExam,
        }),
      });

      setMessage(`${data.message}. Allocation ID: ${data.allocation.id}`);
      setExamId(allocationExam);
      await loadCapacity();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Allocation failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app">
      <header className="topbar">
        <div>
          <div className="brand">PARIKSHA<span>HUB</span></div>
          <p>Examination Management Platform</p>
        </div>
        <div className="status"><span /> API Dashboard</div>
      </header>

      <section className="welcome">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h1>Examination Overview</h1>
          <p>Monitor seat availability, payments and candidate allocation.</p>
        </div>
      </section>

      <section className="panel">
        <div className="section-heading">
          <div>
            <h2>Capacity Monitoring</h2>
            <p>Retrieve live examination capacity from the API.</p>
          </div>
          <span className="tag">LIVE DATA</span>
        </div>

        <form className="inline-form" onSubmit={loadCapacity}>
          <input
            value={examId}
            onChange={(e) => setExamId(e.target.value)}
            placeholder="Enter examination ID"
            required
          />
          <button disabled={loading}>{loading ? "Loading..." : "Load Capacity"}</button>
        </form>

        {capacity && (
          <>
            <div className="stats">
              <div className="stat">
                <span>Total Seats</span>
                <strong>{capacity.totalCapacity}</strong>
              </div>
              <div className="stat">
                <span>Allocated</span>
                <strong>{capacity.totalAllocated}</strong>
              </div>
              <div className="stat">
                <span>Available</span>
                <strong>{capacity.totalRemaining}</strong>
              </div>
              <div className="stat">
                <span>Data Source</span>
                <strong className="source">{capacity.source}</strong>
              </div>
            </div>

            <h3>{capacity.examTitle}</h3>
            <p className="muted">
              Exam date: {new Date(capacity.examDate).toLocaleString()}
            </p>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Centre</th>
                    <th>City</th>
                    <th>Total</th>
                    <th>Allocated</th>
                    <th>Remaining</th>
                    <th>Accessible</th>
                    <th>General</th>
                  </tr>
                </thead>
                <tbody>
                  {capacity.centres.map((centre) => (
                    <tr key={centre.centreId}>
                      <td>{centre.centreName} ({centre.centreCode})</td>
                      <td>{centre.city}</td>
                      <td>{centre.totalCapacity}</td>
                      <td>{centre.totalAllocated}</td>
                      <td>{centre.totalRemaining}</td>
                      <td>{centre.accessibleAllocated}/{centre.accessibleCapacity}</td>
                      <td>{centre.generalAllocated}/{centre.generalCapacity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <div className="two-columns">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Payment Callback</h2>
              <p>Test payment event processing.</p>
            </div>
          </div>

          <form onSubmit={submitPayment}>
            <label>Candidate ID</label>
            <input value={candidateId} onChange={(e) => setCandidateId(e.target.value)} required />

            <label>Amount</label>
            <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} required />

            <label>Provider Event ID</label>
            <input value={providerEventId} onChange={(e) => setProviderEventId(e.target.value)} placeholder="Unique payment reference" required />

            <label>Payment Status</label>
            <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)}>
              <option value="SUCCESS">SUCCESS</option>
              <option value="FAILED">FAILED</option>
            </select>

            <button disabled={loading}>Submit Payment</button>
          </form>
        </section>

        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Candidate Allocation</h2>
              <p>Allocate a candidate to an examination.</p>
            </div>
          </div>

          <form onSubmit={submitAllocation}>
            <label>Candidate ID</label>
            <input value={allocationCandidate} onChange={(e) => setAllocationCandidate(e.target.value)} required />

            <label>Examination ID</label>
            <input value={allocationExam} onChange={(e) => setAllocationExam(e.target.value)} required />

            <button disabled={loading}>Allocate Candidate</button>
          </form>
        </section>
      </div>

      {message && <div className="message" role="status">{message}</div>}

      <footer>ParikshaHub · Examination Allocation & Event Processing System</footer>
    </main>
  );
}
