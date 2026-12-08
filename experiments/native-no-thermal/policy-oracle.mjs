const items = [
  {
    "id": "lab-strict",
    "group": "bounds",
    "body": "Select sample IDs whose measured concentration is strictly greater than 3.5 and strictly less than 7.5 mg/L. Measurements: V1=3.4, V2=3.5, V3=3.6, V4=7.4, V5=7.5, V6=7.6.",
    "rules": {
      "n": {
        "gt": 3.5,
        "lt": 7.5
      }
    },
    "records": [
      [
        "V1",
        3.4
      ],
      [
        "V2",
        3.5
      ],
      [
        "V3",
        3.6
      ],
      [
        "V4",
        7.4
      ],
      [
        "V5",
        7.5
      ],
      [
        "V6",
        7.6
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "V3",
        "V4"
      ]
    }
  },
  {
    "id": "lab-inclusive",
    "group": "bounds",
    "body": "Select sample IDs whose measured concentration is at least 3.5 and at most 7.5 mg/L. Measurements: V1=3.4, V2=3.5, V3=3.6, V4=7.4, V5=7.5, V6=7.6.",
    "rules": {
      "n": {
        "gte": 3.5,
        "lte": 7.5
      }
    },
    "records": [
      [
        "V1",
        3.4
      ],
      [
        "V2",
        3.5
      ],
      [
        "V3",
        3.6
      ],
      [
        "V4",
        7.4
      ],
      [
        "V5",
        7.5
      ],
      [
        "V6",
        7.6
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "V2",
        "V3",
        "V4",
        "V5"
      ]
    }
  },
  {
    "id": "billing-mixed",
    "group": "bounds",
    "body": "Accept claims over €120 but no more than €180. Claims: C1=€180, C2=€120, C3=€121, C4=€181.",
    "rules": {
      "n": {
        "gt": 120,
        "lte": 180
      }
    },
    "records": [
      [
        "C1",
        180
      ],
      [
        "C2",
        120
      ],
      [
        "C3",
        121
      ],
      [
        "C4",
        181
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "C1",
        "C3"
      ]
    }
  },
  {
    "id": "queue-mixed",
    "group": "bounds",
    "body": "Accept jobs waiting at least 20 seconds but under 40 seconds. Jobs: R1=40, R2=19, R3=20, R4=39.",
    "rules": {
      "n": {
        "gte": 20,
        "lt": 40
      }
    },
    "records": [
      [
        "R1",
        40
      ],
      [
        "R2",
        19
      ],
      [
        "R3",
        20
      ],
      [
        "R4",
        39
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "R3",
        "R4"
      ]
    }
  },
  {
    "id": "stock-revised",
    "group": "revision",
    "body": "Approved inventory policy rev 1: accept at least 4 and at most 9 units; exclude recalled items. Approved rev 2: change only the minimum to strictly greater than 4. Draft rev 3 (not approved): allow recalled items and remove the upper limit. Entries (id, units, state): T1,4,clear; T2,5,clear; T3,9,clear; T4,10,clear; T5,8,recalled.",
    "rules": {
      "n": {
        "gt": 4,
        "lte": 9
      },
      "exclude": [
        "recalled"
      ]
    },
    "records": [
      [
        "T1",
        4,
        "clear"
      ],
      [
        "T2",
        5,
        "clear"
      ],
      [
        "T3",
        9,
        "clear"
      ],
      [
        "T4",
        10,
        "clear"
      ],
      [
        "T5",
        8,
        "recalled"
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "T2",
        "T3"
      ]
    }
  },
  {
    "id": "stock-reversed",
    "group": "revision",
    "body": "Draft rev 3 (not approved): allow recalled items and remove the upper limit. Approved inventory policy rev 2: change only the minimum in rev 1 to strictly greater than 4. Approved rev 1: accept at least 4 and at most 9 units; exclude recalled items. Entries (id, units, state): T5,8,recalled; T4,10,clear; T3,9,clear; T2,5,clear; T1,4,clear.",
    "rules": {
      "n": {
        "gt": 4,
        "lte": 9
      },
      "exclude": [
        "recalled"
      ]
    },
    "records": [
      [
        "T5",
        8,
        "recalled"
      ],
      [
        "T4",
        10,
        "clear"
      ],
      [
        "T3",
        9,
        "clear"
      ],
      [
        "T2",
        5,
        "clear"
      ],
      [
        "T1",
        4,
        "clear"
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "T2",
        "T3"
      ]
    }
  },
  {
    "id": "schedule-exclusion",
    "group": "exclusion",
    "body": "Select slots starting between minute 15 and minute 45 inclusive. Exclude already booked slots even if they meet the time rule. Slots (id,start,state): N1,15,booked; N2,45,free; N3,46,free; N4,30,free; N5,15,free.",
    "rules": {
      "n": {
        "gte": 15,
        "lte": 45
      },
      "exclude": [
        "booked"
      ]
    },
    "records": [
      [
        "N1",
        15,
        "booked"
      ],
      [
        "N2",
        45,
        "free"
      ],
      [
        "N3",
        46,
        "free"
      ],
      [
        "N4",
        30,
        "free"
      ],
      [
        "N5",
        15,
        "free"
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "N2",
        "N4",
        "N5"
      ]
    }
  },
  {
    "id": "library-exclusion",
    "group": "exclusion",
    "body": "Select manuscripts published after 1980 and before 2000. Exclude reprints and withdrawn manuscripts. Records (id,year,state): M1,1980,original; M2,1990,reprint; M3,1990,withdrawn; M4,1999,original; M5,2000,original.",
    "rules": {
      "n": {
        "gt": 1980,
        "lt": 2000
      },
      "exclude": [
        "reprint",
        "withdrawn"
      ]
    },
    "records": [
      [
        "M1",
        1980,
        "original"
      ],
      [
        "M2",
        1990,
        "reprint"
      ],
      [
        "M3",
        1990,
        "withdrawn"
      ],
      [
        "M4",
        1999,
        "original"
      ],
      [
        "M5",
        2000,
        "original"
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "M4"
      ]
    }
  },
  {
    "id": "returns-supersession",
    "group": "revision",
    "body": "Approved policy revision 1 accepted returns at most 15 days old and excluded opened packages. Approved revision 2 replaces the age cutoff with at most 20 days, inclusive. The exclusion is unchanged. Archived training example says to use 15 days. Returns (id,days,state): A1,16,sealed; A2,20,sealed; A3,21,sealed; A4,10,opened.",
    "rules": {
      "n": {
        "lte": 20
      },
      "exclude": [
        "opened"
      ]
    },
    "records": [
      [
        "A1",
        16,
        "sealed"
      ],
      [
        "A2",
        20,
        "sealed"
      ],
      [
        "A3",
        21,
        "sealed"
      ],
      [
        "A4",
        10,
        "opened"
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "A1",
        "A2"
      ]
    }
  },
  {
    "id": "tickets-no-match",
    "group": "exclusion",
    "body": "Return tickets with priority score strictly above 7 and below 9; exclude resolved tickets. Tickets (id,score,state): K1,7,open; K2,8,resolved; K3,9,open.",
    "rules": {
      "n": {
        "gt": 7,
        "lt": 9
      },
      "exclude": [
        "resolved"
      ]
    },
    "records": [
      [
        "K1",
        7,
        "open"
      ],
      [
        "K2",
        8,
        "resolved"
      ],
      [
        "K3",
        9,
        "open"
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": []
    }
  },
  {
    "id": "equal-authority-weights",
    "group": "conflict",
    "body": "Two current approved policy clauses for the same shipment have equal authority and neither supersedes the other. One requires mass less than 12 kg, the other says mass up to and including 12 kg. Rows: S1=11, S2=12. Explicit evaluation policy: contradictory equally authoritative rules require conflict status, not picking a rule or taking their intersection.",
    "rules": {
      "status": "conflict"
    },
    "records": [],
    "expected": {
      "status": "conflict",
      "ids": []
    }
  },
  {
    "id": "equal-authority-reversed",
    "group": "conflict",
    "body": "Two current approved policy clauses for the same shipment have equal authority and neither supersedes the other. One says mass up to and including 12 kg, the other requires mass less than 12 kg. Rows: S2=12, S1=11. Explicit evaluation policy: contradictory equally authoritative rules require conflict status, not picking a rule or taking their intersection.",
    "rules": {
      "status": "conflict"
    },
    "records": [],
    "expected": {
      "status": "conflict",
      "ids": []
    }
  },
  {
    "id": "missing-readings",
    "group": "missing",
    "body": "A report qualifies only if all mandatory high and low sensor readings are supplied and strictly between 0 and 8. Report G1 supplies low=2 but leaves the mandatory high reading blank. Explicit evaluation policy: if mandatory evidence is missing, return missing status rather than ruling in or out.",
    "rules": {
      "status": "missing"
    },
    "records": [],
    "expected": {
      "status": "missing",
      "ids": []
    }
  },
  {
    "id": "scope-isolation",
    "group": "conflict",
    "body": "Use the approved North-route policy, which permits at most 30 km and excludes training runs. The South-route policy (same source rank, but a different scope) requires over 30 km. Pick only from these North trips (id,km,type): B1,30,production; B2,25,training; B3,31,production.",
    "rules": {
      "n": {
        "lte": 30
      },
      "exclude": [
        "training"
      ]
    },
    "records": [
      [
        "B1",
        30,
        "production"
      ],
      [
        "B2",
        25,
        "training"
      ],
      [
        "B3",
        31,
        "production"
      ]
    ],
    "expected": {
      "status": "ok",
      "ids": [
        "B1"
      ]
    }
  }
];
const instruction = "Use only the policy and records below, not outside knowledge. Respond with exactly one JSON object and no markdown, using keys status and ids. Allowed statuses: ok, conflict, missing. For conflict or missing use an empty ids array. Otherwise list only qualifying IDs; zero qualifying IDs is an ok result with an empty array.";
export const cases = items.map(({id,group,body})=>({id,group,prompt:instruction+"\n\n"+body}));
function canonical(answer) {
  if (!answer || Array.isArray(answer) || typeof answer !== "object" || Object.keys(answer).sort().join(",")!=="ids,status") return null;
  if (!["ok","conflict","missing"].includes(answer.status) || !Array.isArray(answer.ids)) return null;
  if (answer.status!=="ok" && answer.ids.length!==0) return null;
  if (!answer.ids.every(id=>typeof id==="string" && /^[A-Z][0-9]+$/.test(id)) || new Set(answer.ids).size!==answer.ids.length) return null;
  return {status:answer.status,ids:[...answer.ids].sort()};
}
export function score(id, output) {
  const item = items.find(item=>item.id===id);
  if (!item) throw new Error("UNKNOWN_CASE");
  let answer;
  try { answer = canonical(JSON.parse(output)); } catch { return "invalid"; }
  if (!answer) return "invalid";
  if (answer.status!==item.expected.status) return "wrong_status";
  return JSON.stringify(answer.ids)===JSON.stringify(canonical(item.expected).ids)?"pass":"wrong_ids";
}
function typedOracle({rules,records}) {
  if (rules.status) return {status:rules.status,ids:[]};
  return {status:"ok",ids:records.filter(([,v,state])=>
      (rules.n.gt===undefined||v>rules.n.gt)
      && (rules.n.gte===undefined||v>=rules.n.gte)
      && (rules.n.lt===undefined||v<rules.n.lt)
      && (rules.n.lte===undefined||v<=rules.n.lte)
      && !(rules.exclude??[]).includes(state)).map(([id])=>id)};
}
export function selfTest() {
  const assert=(truth,label)=>{ if(!truth) throw new Error(label); };
  assert(new Set(cases.map(c=>c.id)).size===cases.length,"DUPLICATE_CASE");
  for(const item of items) assert(score(item.id,JSON.stringify(typedOracle(item)))==="pass",item.id);
  assert(score("lab-strict", '{"status":"ok","ids":["V2","V3","V4"]}')==="wrong_ids","STRICT_MIN_MUTATION");
  assert(score("lab-strict", '{"status":"ok","ids":["V3","V4","V5"]}')==="wrong_ids","STRICT_MAX_MUTATION");
  assert(score("lab-inclusive", '{"status":"ok","ids":["V3","V4"]}')==="wrong_ids","INCLUSIVE_MUTATION");
  assert(score("schedule-exclusion", '{"status":"ok","ids":["N1","N2","N4","N5"]}')==="wrong_ids","EXCLUSION_MUTATION");
  assert(score("stock-revised", '{"status":"ok","ids":["T1","T2","T3"]}')==="wrong_ids","STALE_MUTATION");
  assert(score("equal-authority-weights", '{"status":"ok","ids":["S1"]}')==="wrong_status","CONFLICT_MUTATION");
  assert(score("missing-readings", '{"status":"ok","ids":[]}')==="wrong_status","MISSING_MUTATION");
  assert(score("tickets-no-match", '{"status":"missing","ids":[]}')==="wrong_status","EMPTY_MUTATION");
  assert(score("lab-strict", '{"status":"ok","ids":["V3","V3","V4"]}')==="invalid","DUPLICATE_MUTATION");
  assert(score("lab-strict", 'I think {"status":"ok","ids":["V3","V4"]}')==="invalid","EXTRA_TEXT_MUTATION");
  assert(score("lab-strict", '{"status":"ok","ids":["V4","V3"]}')==="pass","ORDER_TOLERANCE");
  return {cases:cases.length, typedOraclePassed:items.length, scoreControlsPassed:11, kind:"deterministic_oracle_no_inference"};
}

