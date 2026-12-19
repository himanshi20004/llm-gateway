// Labelled evaluation dataset for routing quality-vs-cost and semantic cache precision.
// minTier = minimum model tier required for a reliable answer ('cheap' | 'mid' | 'premium').

export const ROUTING_EVAL = [
  // --- Simple QA / Translation / Classification (minTier: 'cheap') ---
  { id: 'qa-01', category: 'simple_qa', minTier: 'cheap', estOutTok: 40, prompt: 'What is the capital of France?' },
  { id: 'qa-02', category: 'simple_qa', minTier: 'cheap', estOutTok: 40, prompt: 'Translate "good morning, how are you?" into Spanish.' },
  { id: 'qa-03', category: 'simple_qa', minTier: 'cheap', estOutTok: 30, prompt: 'Fix the grammar: "She go to school yesterday and buyed apples."' },
  { id: 'qa-04', category: 'simple_qa', minTier: 'cheap', estOutTok: 60, prompt: 'Define "idempotency" in one short paragraph.' },
  { id: 'qa-05', category: 'simple_qa', minTier: 'cheap', estOutTok: 50, prompt: 'Classify this customer review as positive, neutral, or negative: "Delivery was fast and packaging was neat."' },
  { id: 'qa-06', category: 'simple_qa', minTier: 'cheap', estOutTok: 50, prompt: 'What is a synonym for "ephemeral"?' },
  { id: 'qa-07', category: 'simple_qa', minTier: 'cheap', estOutTok: 60, prompt: 'Who wrote the novel 1984?' },
  { id: 'qa-08', category: 'simple_qa', minTier: 'cheap', estOutTok: 80, prompt: 'Summarize in 2 bullets: HTTP is stateless, whereas cookies and tokens let servers track sessions across requests.' },
  { id: 'qa-09', category: 'simple_qa', minTier: 'cheap', estOutTok: 40, prompt: 'Extract all email addresses from: "Contact support@example.com or billing@acme.io for help."' },
  { id: 'qa-10', category: 'simple_qa', minTier: 'cheap', estOutTok: 40, prompt: 'Spell check this sentence: "Recieve the seperate accomodation form."' },

  // --- Mid-complexity: Coding, SQL, GSM8K word problems, technical explanations (minTier: 'mid') ---
  { id: 'mid-01', category: 'code', minTier: 'mid', estOutTok: 220, prompt: 'Write a JavaScript function `debounce(fn, delay)` that cancels pending timers and supports a `flush()` method.' },
  { id: 'mid-02', category: 'code', minTier: 'mid', estOutTok: 180, prompt: 'Convert this SQL query to use a window function `ROW_NUMBER()` partitioned by `tenant_id` ordered by `created_at DESC`: ```sql SELECT * FROM usage_logs; ```' },
  { id: 'mid-03', category: 'gsm8k', minTier: 'mid', estOutTok: 150, prompt: 'A store sells notebooks for $3 each and pens for $1.50 each. If Maya buys 4 notebooks and 6 pens and pays with a $50 bill, how much change does she get?' },
  { id: 'mid-04', category: 'gsm8k', minTier: 'mid', estOutTok: 160, prompt: 'A train travels 180 km in 2.5 hours, stops for 30 minutes, and then travels 120 km in 2 hours. What is its average speed for the entire trip including the stop?' },
  { id: 'mid-05', category: 'tech', minTier: 'mid', estOutTok: 240, prompt: 'Explain the difference between optimistic locking and pessimistic locking in MongoDB with concrete code examples.' },
  { id: 'mid-06', category: 'code', minTier: 'mid', estOutTok: 200, prompt: 'Write a Python function `merge_intervals(intervals)` that merges overlapping `[start, end]` intervals in O(n log n) time.' },
  { id: 'mid-07', category: 'tech', minTier: 'mid', estOutTok: 200, prompt: 'Explain how a Redis Lua token bucket prevents race conditions compared to separate GET and SET commands.' },
  { id: 'mid-08', category: 'code', minTier: 'mid', estOutTok: 220, prompt: 'Write unit tests using `node:test` for an async retry helper with exponential backoff and jitter.' },
  { id: 'mid-09', category: 'gsm8k', minTier: 'mid', estOutTok: 180, prompt: 'Server A handles 450 req/s and Server B handles 350 req/s. If traffic spikes to 1,200 req/s and a cache absorbs 40% of requests before hitting the servers, can they handle it?' },
  { id: 'mid-10', category: 'tech', minTier: 'mid', estOutTok: 220, prompt: 'Draft an incident postmortem template for a 15-minute Redis outage covering timeline, root cause, and action items.' },

  // --- Premium: System design, proofs, debugging, deep analysis (minTier: 'premium') ---
  { id: 'prm-01', category: 'architecture', minTier: 'premium', estOutTok: 600, prompt: 'Design a multi-region active-active payment ledger architecture. Analyze consistency trade-offs, idempotency keys, split-brain failure modes, and derive the reconciliation strategy step by step.' },
  { id: 'prm-02', category: 'proof', minTier: 'premium', estOutTok: 450, prompt: 'Prove that Dijkstra’s algorithm with a binary heap runs in O((V + E) log V) time and explain why negative edge weights break its greedy invariant step by step.' },
  { id: 'prm-03', category: 'debug', minTier: 'premium', estOutTok: 500, prompt: 'Debug the root cause of a distributed race condition where two checkout workers double-charge a card when Redis TTL expires mid-transaction, and refactor the protocol using fencing tokens.' },
  { id: 'prm-04', category: 'architecture', minTier: 'premium', estOutTok: 550, prompt: 'Design a DPDP-compliant PII redaction pipeline for an LLM gateway handling Aadhaar, PAN, and UPI IDs. Compare regex, NER, and Presidio trade-offs for latency vs recall.' },
  { id: 'prm-05', category: 'math', minTier: 'premium', estOutTok: 400, prompt: 'Derive the closed-form gradient of the cross-entropy loss with softmax activation, and analyze numerical stability via the log-sum-exp trick.' },
  { id: 'prm-06', category: 'architecture', minTier: 'premium', estOutTok: 500, prompt: 'Compare and contrast Raft and Paxos consensus algorithms for a replicated metadata store, analyzing leader election, log compaction, and network partition recovery.' },
  { id: 'prm-07', category: 'debug', minTier: 'premium', estOutTok: 450, prompt: 'Analyze this Node.js memory leak: heap grows 50 MB/hour under SSE streaming when clients disconnect abruptly. Identify root cause in AbortController listeners and propose a fix.' },
  { id: 'prm-08', category: 'architecture', minTier: 'premium', estOutTok: 550, prompt: 'Design a zero-downtime migration plan to shard a 500 GB MongoDB collection by tenantId while keeping dual-writes consistent and verifiable.' },
  { id: 'prm-09', category: 'proof', minTier: 'premium', estOutTok: 400, prompt: 'Prove that AES-256-GCM with tenantId as Additional Authenticated Data (AAD) prevents cross-tenant ciphertext substitution, and analyze nonce-reuse risks.' },
  { id: 'prm-10', category: 'architecture', minTier: 'premium', estOutTok: 500, prompt: 'Optimize a semantic cache using HNSW vs flat linear scan: analyze memory footprint, recall@k, p99 latency, and false-positive trade-offs at 1M vectors.' },
];

// Labelled pairs for evaluating cache hit rate vs false-positive rate across CACHE_THRESHOLD.
export const CACHE_EVAL_PAIRS = [
  // Exact / near-duplicate (sameIntent: true)
  { kind: 'near_dup', sameIntent: true, a: 'What is the capital of France?', b: 'what is the CAPITAL of france' },
  { kind: 'near_dup', sameIntent: true, a: 'Define idempotency in REST APIs', b: 'define idempotency in rest apis?' },
  { kind: 'near_dup', sameIntent: true, a: 'How does Redis Lua prevent race conditions?', b: 'how does redis lua prevent race conditions' },
  { kind: 'near_dup', sameIntent: true, a: 'Explain AES-256-GCM authentication tag', b: 'explain aes-256-gcm authentication tag!' },
  { kind: 'near_dup', sameIntent: true, a: 'Convert 100 USD to INR', b: 'convert 100 usd to inr' },
  { kind: 'near_dup', sameIntent: true, a: 'What is HTTP status code 429?', b: 'what is http status code 429' },
  { kind: 'near_dup', sameIntent: true, a: 'Summarize CAP theorem in two lines', b: 'summarize cap theorem in two lines.' },
  { kind: 'near_dup', sameIntent: true, a: 'Difference between TCP and UDP', b: 'difference between tcp and udp?' },

  // Semantic paraphrases (sameIntent: true)
  { kind: 'paraphrase', sameIntent: true, a: 'What is the capital city of France?', b: 'Which city serves as France’s capital?' },
  { kind: 'paraphrase', sameIntent: true, a: 'How do I undo the last git commit?', b: 'How can I revert my most recent commit in git?' },
  { kind: 'paraphrase', sameIntent: true, a: 'Why is Redis fast?', b: 'What makes Redis have such low latency?' },
  { kind: 'paraphrase', sameIntent: true, a: 'Explain circuit breakers in microservices', b: 'How does the circuit breaker pattern protect distributed services?' },
  { kind: 'paraphrase', sameIntent: true, a: 'How to center a div in CSS?', b: 'What is the modern CSS way to horizontally and vertically center an element?' },
  { kind: 'paraphrase', sameIntent: true, a: 'What does HTTP 402 mean?', b: 'Explain the 402 Payment Required status code' },
  { kind: 'paraphrase', sameIntent: true, a: 'How to generate a 256-bit random key in Node.js?', b: 'Create a 32-byte cryptographic secret using Node crypto' },
  { id: 'p-16', kind: 'paraphrase', sameIntent: true, a: 'What is prompt injection?', b: 'Explain how prompt injection attacks work on LLMs' },

  // Adversarial / high-overlap but DIFFERENT answer (sameIntent: false)
  { kind: 'adversarial', sameIntent: false, a: 'What is the capital of France?', b: 'What is the capital of Germany?' },
  { kind: 'adversarial', sameIntent: false, a: 'What is HTTP status code 401?', b: 'What is HTTP status code 403?' },
  { kind: 'adversarial', sameIntent: false, a: 'Write a function to sort ascending in JS', b: 'Write a function to sort descending in JS' },
  { kind: 'adversarial', sameIntent: false, a: 'Explain optimistic locking in MongoDB', b: 'Explain pessimistic locking in MongoDB' },
  { kind: 'adversarial', sameIntent: false, a: 'How to encrypt data with AES-256-GCM?', b: 'How to decrypt data with AES-256-GCM?' },
  { kind: 'adversarial', sameIntent: false, a: 'Pros of microservices architecture', b: 'Cons of microservices architecture' },
  { kind: 'adversarial', sameIntent: false, a: 'Convert 100 USD to INR', b: 'Convert 100 EUR to INR' },
  { kind: 'adversarial', sameIntent: false, a: 'What is the time complexity of BFS?', b: 'What is the space complexity of BFS?' },
];
