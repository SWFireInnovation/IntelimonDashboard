const net = require("net");

async function isServerUp (url, timeoutMS = 3000) {
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), timeoutMS);

  try {
    const res = await fetch(url, {
      method: "HEAD",
      signal: controller.signal,
    });
    return res.status === 200;
  } catch (error) {
    return false;
  } finally {
    clearTimeout(abortTimer);
  }
}

async function waitFor(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function waitForServer(url, options = {}) {
  const {
    maxAttempts = 10,
    baseDelayMs = 4000,
    maxDelayMs = 10000,
    backoffFactor = 1.5,
    timeoutMs = 2000,
    onStatus = () => {},
  } = options;

  let nextDelay = baseDelayMs;
  let lastDelay = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (await isServerUp(url, timeoutMs)) {
      onStatus(`Server responded on attempt ${attempt} after ${lastDelay/1000}sec delay`);
      return true;
    }
    lastDelay = nextDelay;

    if (attempt < maxAttempts) {
      onStatus(`Server check attempt ${attempt}/${maxAttempts} failed. Retrying in: ${nextDelay/1000}sec`);
      await waitFor(nextDelay);
      nextDelay = getNextDelay(attempt, baseDelayMs, maxDelayMs, backoffFactor);
    }
  }  

  onStatus(`Failed to connect to server ${maxAttempts} times. Goodbye`);
  return false;
}

function getNextDelay(attempt, baseDelayMs, maxDelayMs, backoffFactor) {
  const current_delay = baseDelayMs * Math.pow(backoffFactor, attempt);
  return Math.min(current_delay, maxDelayMs);
}

function findFreePort(host = "127.0.0.1") {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);

    server.listen(0, host, () => {
      const { port } = server.address();
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}


module.exports = { waitFor, isServerUp, waitForServer, findFreePort, getNextDelay };
