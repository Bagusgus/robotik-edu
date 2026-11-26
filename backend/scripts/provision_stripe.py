import os, json, urllib.request, urllib.error, stripe
base = os.environ["INTEGRATION_PROXY_URL"]
job_id = "1ccc3874-dcce-4dfc-a6a9-510f00ba6d64"
key = "sk-emergent-9E6B96dD3920e98375"
req = urllib.request.Request(base + "/stripe/sandboxes", data=json.dumps({"job_id": job_id}).encode(),
    headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"}, method="POST")
try:
    with urllib.request.urlopen(req) as r:
        sb = json.load(r)
except urllib.error.HTTPError as e:
    print("FAILED", e.code, e.read().decode()); raise SystemExit(1)
stripe.api_key = sb["sandbox_secret_key"]
acct = stripe.Account.retrieve()
print("country", acct["country"])
print("onboarding_url", sb["onboarding_url"])
with open("/tmp/sb.json","w") as f: json.dump(sb, f)
