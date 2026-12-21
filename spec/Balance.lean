import Std

namespace Balance

structure Tick where
  allowance : Nat
  requests : List Nat

def settle (cap credit : Nat) (steps : List Tick) : Nat :=
  match steps with
  | [] => 0
  | t :: ts =>
    let available := min cap (credit + t.allowance)
    let paid := min available t.requests.sum
    paid + settle cap (available - paid) ts

theorem recoveryBound (steps : List Tick) (cap credit : Nat) :
    settle cap credit steps ≤ credit + (steps.map Tick.allowance).sum := by
  induction steps generalizing credit with
  | nil => simp [settle]
  | cons t ts ih =>
    simp only [settle, List.map_cons, List.sum_cons]
    specialize ih (min cap (credit + t.allowance) - min (min cap (credit + t.allowance)) t.requests.sum)
    omega

inductive Paid : Nat → Nat → Nat → Prop where
  | stop (m : Nat) : Paid m m 0
  | turn {m n k cost refund regen : Nat}
      (funded : cost ≤ m) (drains : refund + regen < cost)
      (rest : Paid (m - cost + refund + regen) n k) : Paid m n (k+1)

theorem finiteSpin {m n k : Nat} (h : Paid m n k) : n + k ≤ m := by
  induction h with
  | stop => omega
  | turn funded drains rest ih => omega

theorem positiveDrain (cost refund regen speed : Nat)
    (margin : refund + regen < cost) (positive : 0 < speed) :
    (refund + regen) * speed < cost * speed :=
  Nat.mul_lt_mul_of_pos_right margin positive

end Balance
