/** What visitors can try first. The small model judges these sentences well. */
export const TRY = {
  text: `Redis keeps its data in memory. It was first released in 2012. Redis supports replication between servers. It cannot save its data to disk. By default, Redis evicts the least recently used keys. PostgreSQL is a relational database.`,
  source: `Redis is an in-memory data store. It was first released in 2009 by Salvatore Sanfilippo. Redis supports replication, and it can save snapshots of its data to disk. By default, Redis does not evict any keys: when the memory is full, writes return an error.

PostgreSQL is an object-relational database system with over 35 years of active development.`,
};

/** The example of the backedby package. Its recorded output is on the page. */
export const ANSWER = `Dijkstra's algorithm was published in 1956. It finds the shortest paths from one vertex to every other vertex.
It works correctly on graphs with negative edge weights. Bellman-Ford runs in O(VE) time and can handle negative weights.

Merge sort is stable and runs in O(n^2) in the worst case. It usually needs linear extra memory.
Merge sort was invented by John von Neumann.
`;
export const NOTES = `# Dijkstra's algorithm

Dijkstra's algorithm finds the shortest paths from one vertex to all others in a weighted graph.
It was conceived by computer scientist Edsger W. Dijkstra in 1956 and published three years later.
The algorithm requires that all edge weights are non-negative. With a binary heap it runs in O((V + E) log V) time.

## Negative edges

With negative edge weights the algorithm can return wrong distances, because a vertex is never
revisited once its distance is final. The Bellman-Ford algorithm handles negative weights, at the cost of O(VE) time.

# Merge sort

Merge sort is a stable sorting algorithm. It divides the list into two halves, sorts each half recursively and then merges the two sorted halves.

Its running time is O(n log n) in the worst case. Most implementations need O(n) extra memory.
`;
